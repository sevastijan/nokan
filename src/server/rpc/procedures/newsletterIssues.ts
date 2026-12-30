/**
 * Newsletter issues: drafts, preview, test e-mail to the caller and sending to
 * the whole list through Resend (senders and up). Sent issues are read-only.
 *
 * @module server/rpc/procedures/newsletterIssues
 */

import type { Prisma } from '@/generated/prisma/client';
import type { NewsletterDeliveryStatus, NewsletterIssue, NewsletterIssueDraft, NewsletterIssueInput, NewsletterIssuePreview, NewsletterIssueStatus, NewsletterIssueSummary, NewsletterTemplateId } from '@/app/types/newsletterTypes';
import type { Db } from '@/server/db/client';
import { procedure } from '../procedure';
import { badRequest, notFound } from '../errors';
import { auditOutreach, requireId } from '@/server/outreach/access';
import { assertListRole, optionalText } from '@/server/newsletter/lists';
import { queueIssue, renderIssue, runNewsletterTick, unsubscribeHeaders, type IssueContent } from '@/server/newsletter/issues';
import { newsletterUnsubscribeUrl } from '@/server/newsletter/links';
import { themeOfList } from '@/server/newsletter/mails';
import { findIssueTemplate, readIssueContent } from '@/server/newsletter/templates';
import { formatFrom, getResendKey, ResendError, sendEmail } from '@/server/newsletter/resend';
import { suppressedAmong } from '@/server/outreach/suppression';

const DELIVERY_STATUSES: readonly NewsletterDeliveryStatus[] = ['queued', 'sent', 'delivered', 'bounced', 'complained', 'failed'];

/** Longest issue body. */
const MAX_BODY = 50_000;

type IssueRow = Prisma.newsletter_issuesGetPayload<Record<string, never>>;
type ListRow = Awaited<ReturnType<typeof assertListRole>>;

/**
 * @param db - Prisma client.
 * @param issueIds - Issues.
 * @returns Delivery counts per issue and status.
 */
async function deliveryCounts(db: Db, issueIds: string[]): Promise<Map<string, Record<NewsletterDeliveryStatus, number>>> {
     const grouped = issueIds.length ? await db.newsletter_deliveries.groupBy({ by: ['issue_id', 'status'], where: { issue_id: { in: issueIds } }, _count: { _all: true } }) : [];
     return new Map(issueIds.map((id) => [id, Object.fromEntries(DELIVERY_STATUSES.map((s) => [s, grouped.find((g) => g.issue_id === id && g.status === s)?._count._all ?? 0])) as Record<NewsletterDeliveryStatus, number>]));
}

/**
 * @param row - Issue row.
 * @param deliveries - Its delivery counts.
 * @returns Issue summary for the client.
 */
function toSummary(row: IssueRow, deliveries: Record<NewsletterDeliveryStatus, number>, unsubscribes = 0): NewsletterIssueSummary {
     return { id: row.id, subject: row.subject, status: row.status as NewsletterIssueStatus, last_error: row.last_error, sent_at: row.sent_at?.toISOString() ?? null, created_at: row.created_at.toISOString(), deliveries, unsubscribes };
}

/** Window after an issue in which an unsubscribe counts against it. */
const UNSUBSCRIBE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * @param db - Prisma client.
 * @param row - Issue.
 * @returns Recipients who unsubscribed within the window after the issue started sending.
 */
async function unsubscribesOf(db: Db, row: IssueRow): Promise<number> {
     if (row.status === 'draft') return 0;
     const from = row.sent_at ?? row.updated_at;
     return db.newsletter_deliveries.count({
          where: { issue_id: row.id, newsletter_subscribers: { status: 'unsubscribed', unsubscribed_at: { gte: from, lt: new Date(from.getTime() + UNSUBSCRIBE_WINDOW_MS) } } },
     });
}

/**
 * Loads an issue of a list the caller may send from.
 *
 * @param db - Prisma client.
 * @param user - Caller.
 * @param listId - List.
 * @param id - Issue.
 * @returns The list and the issue.
 */
async function loadIssue(db: Db, user: Parameters<typeof assertListRole>[1], listId: unknown, id: unknown): Promise<{ list: ListRow; issue: IssueRow }> {
     const list = await assertListRole(db, user, listId, 'sender');
     const issue = await db.newsletter_issues.findFirst({ where: { id: requireId(id, 'issue id'), list_id: list.id } });
     if (!issue) throw notFound('Issue not found');
     return { list, issue };
}

/**
 * @param db - Prisma client.
 * @param list - List.
 * @returns Brand data for rendering.
 */
async function brandOf(db: Db, list: ListRow) {
     const ws = await db.outreach_workspaces.findUniqueOrThrow({ where: { id: list.workspace_id }, select: { legal_footer: true, privacy_url: true } });
     return { listName: list.name, legalFooter: ws.legal_footer, privacyUrl: ws.privacy_url, theme: themeOfList(list) };
}

/**
 * @param db - Prisma client.
 * @param list - List.
 * @returns Subscribed addresses not on the suppression list.
 */
async function recipientCount(db: Db, list: ListRow): Promise<number> {
     const subs = await db.newsletter_subscribers.findMany({ where: { list_id: list.id, status: 'subscribed' }, select: { email: true } });
     const blocked = await suppressedAmong(db, list.workspace_id, subs.map((s) => s.email));
     return subs.length - blocked.size;
}

/** Checked fields of an issue, as they are stored. */
interface IssueFields {
     subject?: string;
     preheader?: string | null;
     body?: string;
     template?: NewsletterTemplateId | null;
     content?: Prisma.InputJsonObject;
}

/**
 * Checks the editable fields of an issue; one rule set for saving and for the
 * preview of what is typed.
 *
 * @param input - Fields sent by the editor; a field left out is not touched.
 * @param strict - Saving: an empty subject or a template field with a problem
 * is refused. Preview: the subject may be empty and such a field is left out,
 * as it would be left out of a mail.
 * @returns The fields that were sent, checked.
 * @throws RpcError 400 for a body over the limit, an unknown template and, when strict, the cases above.
 */
function readIssueFields(input: NewsletterIssueDraft, strict: boolean): IssueFields {
     const out: IssueFields = {};
     if (input.subject !== undefined) {
          const subject = optionalText(input.subject, 200);
          if (!subject && strict) throw badRequest('Podaj temat wydania');
          out.subject = subject ?? '';
     }
     if (input.preheader !== undefined) out.preheader = optionalText(input.preheader, 200);
     if (input.body !== undefined) {
          if (typeof input.body !== 'string' || input.body.length > MAX_BODY) throw badRequest('Treść jest za długa');
          out.body = input.body;
     }
     if (input.template !== undefined) {
          if (input.template !== null && !findIssueTemplate(input.template)) throw badRequest('Nieznany szablon wydania');
          out.template = input.template;
     }
     if (input.content !== undefined) {
          const { content, problems } = readIssueContent(input.content);
          if (strict && problems.length) throw badRequest(problems[0]);
          out.content = content as Prisma.InputJsonObject;
     }
     return out;
}

export const newsletterIssueProcedures = {
     /** Issues of a list, newest first, with delivery counts (senders). */
     getNewsletterIssues: procedure<string, NewsletterIssueSummary[]>(async ({ db, user }, listId) => {
          const list = await assertListRole(db, user, listId, 'sender');
          const rows = await db.newsletter_issues.findMany({ where: { list_id: list.id }, orderBy: { created_at: 'desc' } });
          const counts = await deliveryCounts(db, rows.map((r) => r.id));
          const unsubscribes = await Promise.all(rows.map((r) => unsubscribesOf(db, r)));
          return rows.map((r, i) => toSummary(r, counts.get(r.id)!, unsubscribes[i]));
     }),

     /** One issue with its content (senders). */
     getNewsletterIssue: procedure<{ listId: string; id: string }, NewsletterIssue>(async ({ db, user }, { listId, id }) => {
          const { issue } = await loadIssue(db, user, listId, id);
          const counts = await deliveryCounts(db, [issue.id]);
          const template = findIssueTemplate(issue.template) ? (issue.template as NewsletterTemplateId) : null;
          return { ...toSummary(issue, counts.get(issue.id)!, await unsubscribesOf(db, issue)), preheader: issue.preheader, body: issue.body, template, content: readIssueContent(issue.content).content };
     }),

     /** Starts a draft (senders). */
     createNewsletterIssue: procedure<{ listId: string; subject: string }, { id: string }>(async ({ db, user }, { listId, subject }) => {
          const list = await assertListRole(db, user, listId, 'sender');
          const title = optionalText(subject, 200);
          if (!title) throw badRequest('Podaj temat wydania');
          const row = await db.newsletter_issues.create({ data: { list_id: list.id, subject: title, created_by: user.id } });
          return { id: row.id };
     }),

     /** Saves a draft (senders). */
     updateNewsletterIssue: procedure<{ listId: string; id: string; data: NewsletterIssueInput }, { id: string }>(async ({ db, user }, { listId, id, data }) => {
          const { list, issue } = await loadIssue(db, user, listId, id);
          if (issue.status !== 'draft') throw badRequest('Wysłanego wydania nie można zmieniać');
          const input = data ?? {};
          const update: Prisma.newsletter_issuesUpdateInput = { updated_at: new Date(), ...readIssueFields(input, true) };
          if (input.list_id !== undefined && input.list_id !== list.id) {
               const target = await db.newsletter_lists.findUnique({ where: { id: requireId(input.list_id, 'list id') }, select: { id: true, workspace_id: true } });
               // The caller is a sender of this space; a list of another space is refused whatever their role there
               if (!target || target.workspace_id !== list.workspace_id) throw badRequest('Wydanie można przenieść tylko na listę tej samej przestrzeni');
               update.newsletter_lists = { connect: { id: target.id } };
          }
          await db.newsletter_issues.update({ where: { id: issue.id }, data: update });
          return { id: issue.id };
     }),

     /** Deletes a draft (senders). */
     deleteNewsletterIssue: procedure<{ listId: string; id: string }, { id: string }>(async ({ db, user }, { listId, id }) => {
          const { issue } = await loadIssue(db, user, listId, id);
          if (issue.status !== 'draft') throw badRequest('Wysłanego wydania nie można usunąć');
          await db.newsletter_issues.delete({ where: { id: issue.id } });
          return { id: issue.id };
     }),

     /**
      * Renders the issue as a recipient will see it (senders), with the same
      * function as the test mail and the real mails. A draft may come with what
      * the editor holds and has not saved yet; a sent issue shows what was sent.
      */
     previewNewsletterIssue: procedure<{ listId: string; id: string; draft?: NewsletterIssueDraft }, NewsletterIssuePreview>(async ({ db, user }, { listId, id, draft }) => {
          const { list, issue } = await loadIssue(db, user, listId, id);
          const shown: IssueContent = issue.status === 'draft' && draft ? { ...issue, ...readIssueFields(draft, false) } : issue;
          const mail = renderIssue(shown, await brandOf(db, list), newsletterUnsubscribeUrl('preview'));
          return { ...mail, recipients: await recipientCount(db, list) };
     }),

     /** Sends the issue to the caller's own address with a "[TEST]" subject (senders). */
     sendNewsletterTest: procedure<{ listId: string; id: string }, { to: string }>(async ({ db, user }, { listId, id }) => {
          const { list, issue } = await loadIssue(db, user, listId, id);
          const apiKey = await getResendKey(db, list.workspace_id);
          if (!apiKey) throw badRequest('Najpierw zapisz klucz Resend w zakładce Newsletter');
          if (!list.from_email) throw badRequest('Ustaw adres nadawcy w ustawieniach listy');
          const url = newsletterUnsubscribeUrl('preview');
          const mail = renderIssue(issue, await brandOf(db, list), url);
          try {
               await sendEmail(apiKey, { from: formatFrom(list.from_name, list.from_email), to: [user.email], subject: `[TEST] ${mail.subject}`, html: mail.html, text: mail.text, ...(list.reply_to ? { reply_to: list.reply_to } : {}), headers: unsubscribeHeaders(url), tags: [{ name: 'kind', value: 'test' }] });
          } catch (err) {
               if (err instanceof ResendError) throw badRequest(`Resend: ${err.message}`);
               throw err;
          }
          return { to: user.email };
     }),

     /**
      * Sends the issue to every subscribed address (senders). Also resumes a
      * failed issue: addresses that already got it are not sent again.
      */
     sendNewsletterIssue: procedure<{ listId: string; id: string }, { queued: number }>(async ({ db, user }, { listId, id }) => {
          const { list, issue } = await loadIssue(db, user, listId, id);
          if (issue.status !== 'draft' && issue.status !== 'failed') throw badRequest('To wydanie jest już wysyłane albo wysłane');
          if (!issue.body.trim()) throw badRequest('Wydanie nie ma treści');
          if (!(await getResendKey(db, list.workspace_id))) throw badRequest('Najpierw zapisz klucz Resend w zakładce Newsletter');
          if (!list.from_email) throw badRequest('Ustaw adres nadawcy w ustawieniach listy');
          const queued = await queueIssue(db, issue.id, list.id, list.workspace_id);
          const pending = await db.newsletter_deliveries.count({ where: { issue_id: issue.id, status: 'queued' } });
          if (!pending) throw badRequest('Brak zapisanych osób, do których można wysłać');
          await db.newsletter_issues.update({ where: { id: issue.id }, data: { status: 'sending', last_error: null, updated_at: new Date() } });
          await auditOutreach(db, list.workspace_id, user.id, 'newsletter.issue_sent', { list_id: list.id, issue_id: issue.id, queued: pending });
          // First batches go out right away; the scheduler loop sends the rest every minute
          await runNewsletterTick(db, { maxBatches: 3 });
          return { queued };
     }),
};
