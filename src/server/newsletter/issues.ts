/**
 * Rendering and sending of newsletter issues. Clicking "send" queues one
 * delivery row per subscribed address; {@link runNewsletterTick} (called right
 * away and then every minute by the scheduler loop) sends queued rows in Resend
 * batches of 100. Each row is leased before sending, and each batch carries an
 * idempotency key, so parallel ticks or a retry after a crash do not send twice.
 *
 * @module server/newsletter/issues
 */

import { createHash } from 'node:crypto';
import type { Db } from '@/server/db/client';
import { suppressedAmong } from '@/server/outreach/suppression';
import { footer, frame, themeOfList, type MailBrand, type RenderedMail } from './mails';
import { markdownToHtml, markdownToText } from './markdown';
import { findIssueTemplate, readIssueContent } from './templates';
import { newsletterUnsubscribeUrl } from './links';
import { formatFrom, getResendKey, RESEND_BATCH_LIMIT, ResendError, sendBatch, type ResendEmail } from './resend';

/** How long a leased delivery stays reserved before another tick may take it. */
const LEASE_MS = 2 * 60 * 1000;

/** What an issue needs to render. */
export interface IssueContent {
     subject: string;
     preheader: string | null;
     body: string;
     /** Id of a layout from the template registry; empty or unknown keeps the plain frame. */
     template?: string | null;
     /** Fields of the layout, as stored. */
     content?: unknown;
}

/**
 * Renders an issue for one recipient: with its template when it has one,
 * otherwise in the plain frame.
 *
 * @param issue - Subject, preheader, Markdown body, template and its fields.
 * @param brand - List and space.
 * @param unsubscribeUrl - The recipient's unsubscribe link.
 * @returns E-mail.
 */
export function renderIssue(issue: IssueContent, brand: MailBrand, unsubscribeUrl: string): RenderedMail {
     const template = findIssueTemplate(issue.template);
     if (template) return { subject: issue.subject, ...template.render({ issue, content: readIssueContent(issue.content).content, brand, unsubscribeUrl }) };
     const foot = footer(brand, unsubscribeUrl);
     return {
          subject: issue.subject,
          html: frame(markdownToHtml(issue.body), foot.html, issue.preheader ?? '', brand.theme, brand.listName),
          text: `${markdownToText(issue.body)}\n\n--\n${foot.text}`,
     };
}

/**
 * @param url - Unsubscribe link.
 * @returns RFC 2369 / RFC 8058 headers.
 */
export function unsubscribeHeaders(url: string): Record<string, string> {
     return { 'List-Unsubscribe': `<${url}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' };
}

/**
 * Queues a delivery for every subscribed address not on the suppression list.
 * Safe to call again (e.g. resuming a failed issue): existing rows stay.
 *
 * @param db - Prisma client.
 * @param issueId - Issue.
 * @param listId - Its list.
 * @param workspaceId - Its space.
 * @returns Number of new deliveries.
 */
export async function queueIssue(db: Db, issueId: string, listId: string, workspaceId: string): Promise<number> {
     const subscribers = await db.newsletter_subscribers.findMany({ where: { list_id: listId, status: 'subscribed' }, select: { id: true, email: true } });
     const blocked = await suppressedAmong(db, workspaceId, subscribers.map((s) => s.email));
     const rows = subscribers.filter((s) => !blocked.has(s.email)).map((s) => ({ issue_id: issueId, subscriber_id: s.id, email: s.email, updated_at: new Date(0) }));
     let created = 0;
     for (let i = 0; i < rows.length; i += 1000) created += (await db.newsletter_deliveries.createMany({ data: rows.slice(i, i + 1000), skipDuplicates: true })).count;
     return created;
}

/**
 * Leases up to one batch of queued deliveries of sending issues.
 *
 * @param db - Prisma client.
 * @param now - Clock.
 * @returns Leased rows.
 */
async function leaseBatch(db: Db, now: Date): Promise<Array<{ id: string; issue_id: string; subscriber_id: string; email: string }>> {
     const stale = new Date(now.getTime() - LEASE_MS);
     return db.$queryRaw`
          UPDATE newsletter_deliveries SET updated_at = ${now}
          WHERE id IN (
               SELECT d.id FROM newsletter_deliveries d
               JOIN newsletter_issues i ON i.id = d.issue_id
               WHERE i.status = 'sending' AND d.status = 'queued' AND d.updated_at < ${stale}
               ORDER BY d.issue_id, d.id
               LIMIT ${RESEND_BATCH_LIMIT}
               FOR UPDATE OF d SKIP LOCKED
          )
          RETURNING id, issue_id, subscriber_id, email`;
}

/**
 * Marks issues without queued deliveries as sent (or failed when nothing went out).
 *
 * @param db - Prisma client.
 * @param now - Clock.
 * @returns Ids of finished issues.
 */
async function finishIssues(db: Db, now: Date): Promise<string[]> {
     const sending = await db.newsletter_issues.findMany({ where: { status: 'sending', newsletter_deliveries: { none: { status: 'queued' } } }, select: { id: true } });
     for (const { id } of sending) {
          const delivered = await db.newsletter_deliveries.count({ where: { issue_id: id, status: { notIn: ['queued', 'failed'] } } });
          await db.newsletter_issues.update({ where: { id }, data: delivered ? { status: 'sent', sent_at: now, updated_at: now } : { status: 'failed', last_error: 'Nie wysłano żadnego maila', updated_at: now } });
     }
     return sending.map((s) => s.id);
}

/** Result of one tick. */
export interface NewsletterTickResult {
     sent: number;
     failed: number;
     finished: string[];
}

/**
 * Sends queued deliveries.
 *
 * @param db - Prisma client.
 * @param opts - Most batches in this tick and the clock.
 * @returns Counts of sent and failed e-mails and finished issues.
 */
export async function runNewsletterTick(db: Db, opts: { maxBatches?: number; now?: Date } = {}): Promise<NewsletterTickResult> {
     const now = opts.now ?? new Date();
     const result: NewsletterTickResult = { sent: 0, failed: 0, finished: [] };
     const stopped = new Set<string>();
     for (let n = 0; n < (opts.maxBatches ?? 20); n += 1) {
          const leased = (await leaseBatch(db, now)).filter((d) => !stopped.has(d.issue_id));
          if (!leased.length) break;
          for (const issueId of [...new Set(leased.map((d) => d.issue_id))]) {
               const rows = leased.filter((d) => d.issue_id === issueId);
               const outcome = await sendIssueBatch(db, issueId, rows, now);
               result.sent += outcome.sent;
               result.failed += outcome.failed;
               if (outcome.stop) stopped.add(issueId);
          }
     }
     result.finished = await finishIssues(db, now);
     return result;
}

/**
 * Sends one batch of one issue.
 *
 * @param db - Prisma client.
 * @param issueId - Issue.
 * @param rows - Leased deliveries of that issue.
 * @param now - Clock.
 * @returns Counts, and whether the issue must stop (bad key or sender).
 */
async function sendIssueBatch(db: Db, issueId: string, rows: Array<{ id: string; subscriber_id: string; email: string }>, now: Date): Promise<{ sent: number; failed: number; stop: boolean }> {
     const issue = await db.newsletter_issues.findUniqueOrThrow({ where: { id: issueId }, include: { newsletter_lists: { include: { outreach_workspaces: true } } } });
     const list = issue.newsletter_lists;
     const ws = list.outreach_workspaces;
     const fail = async (message: string) => {
          await db.newsletter_issues.update({ where: { id: issueId }, data: { status: 'failed', last_error: message, updated_at: now } });
          return { sent: 0, failed: 0, stop: true };
     };
     const apiKey = await getResendKey(db, ws.id);
     if (!apiKey) return fail('Brak klucza Resend w przestrzeni');
     if (!list.from_email) return fail('Lista nie ma adresu nadawcy');

     // Addresses that left the list after the issue was queued are skipped
     const still = new Set((await db.newsletter_subscribers.findMany({ where: { id: { in: rows.map((r) => r.subscriber_id) }, status: 'subscribed' }, select: { id: true } })).map((s) => s.id));
     const gone = rows.filter((r) => !still.has(r.subscriber_id));
     if (gone.length) await db.newsletter_deliveries.updateMany({ where: { id: { in: gone.map((r) => r.id) } }, data: { status: 'failed', error: 'wypisany przed wysyłką', updated_at: now } });
     const batch = rows.filter((r) => still.has(r.subscriber_id));
     if (!batch.length) return { sent: 0, failed: gone.length, stop: false };

     const brand: MailBrand = { listName: list.name, legalFooter: ws.legal_footer, privacyUrl: ws.privacy_url, theme: themeOfList(list) };
     const emails: ResendEmail[] = batch.map((r) => {
          const url = newsletterUnsubscribeUrl(r.subscriber_id);
          const mail = renderIssue(issue, brand, url);
          return {
               from: formatFrom(list.from_name, list.from_email!),
               to: [r.email],
               subject: mail.subject,
               html: mail.html,
               text: mail.text,
               ...(list.reply_to ? { reply_to: list.reply_to } : {}),
               headers: unsubscribeHeaders(url),
               tags: [{ name: 'issue', value: issueId }, { name: 'delivery', value: r.id }],
          };
     });
     const idempotencyKey = `newsletter-${createHash('sha256').update(batch.map((r) => r.id).sort().join(',')).digest('hex').slice(0, 40)}`;
     try {
          const ids = await sendBatch(apiKey, emails, idempotencyKey);
          await db.$transaction(batch.map((r, i) => db.newsletter_deliveries.update({ where: { id: r.id }, data: { status: 'sent', provider_message_id: ids[i] ?? null, updated_at: now } })));
          return { sent: batch.length, failed: gone.length, stop: false };
     } catch (err) {
          if (!(err instanceof ResendError)) throw err;
          if (err.status === 401 || err.status === 403) return fail(`Resend odrzucił klucz: ${err.message}`);
          if (err.status === 429 || err.status >= 500) return { sent: 0, failed: gone.length, stop: true };
          await db.newsletter_deliveries.updateMany({ where: { id: { in: batch.map((r) => r.id) } }, data: { status: 'failed', error: err.message.slice(0, 300), updated_at: now } });
          await db.newsletter_issues.update({ where: { id: issueId }, data: { last_error: err.message.slice(0, 300), updated_at: now } });
          return { sent: 0, failed: batch.length + gone.length, stop: false };
     }
}
