/**
 * Reply and bounce detection. Every few minutes each connected mailbox reads
 * the mail that arrived since its cursor (Gmail history), matches it to an
 * enrollment by thread, In-Reply-To or (for bounces) the recipient address, and:
 *
 * - reply: stops the enrollment (`replied`), keeps its whole text for the
 *   replies inbox, logs a CRM activity and notifies whoever enrolled the
 *   contact (the notification opens the conversation);
 * - auto-reply (out of office etc.): only recorded, the sequence goes on;
 * - bounce: stops the enrollment (`bounced`) and suppresses the address.
 *
 * @module server/outreach/inbox
 */

import type { Db } from '@/server/db/client';
import { driverFor, MailboxAuthError, type IncomingEmail } from './drivers';
import { addSuppression } from './suppression';
import { ownAddresses } from './mailboxes';
import { MAX_BODY_CHARS } from './drivers/gmailBody';
import { replyPath } from './replyQueue';

/** How often a mailbox is read. */
export const SYNC_INTERVAL_MS = 5 * 60 * 1000;

/** What an incoming message is. */
export type IncomingKind = 'reply' | 'auto_reply' | 'bounce' | 'own';

const BOUNCE_SENDER = /^(mailer-daemon|postmaster|mail-daemon|mailerdaemon)@/i;
const AUTO_SUBJECT = /^(automatic reply|auto(matic)?[- ]?reply|autoreply|out of (the )?office|odpowied[źz] automatyczna|automatyczna odpowied[źz]|poza biurem|nieobecno[śs][ćc]|jestem nieobecn|urlop)/i;
const AUTO_PRECEDENCE = /^(auto_reply|bulk|junk|list)$/i;
const EMAIL_IN_TEXT = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

/**
 * Classifies an incoming message by its headers.
 *
 * @param msg - Message.
 * @param mailboxEmails - Addresses of the mailbox, its aliases included (its own copies are ignored).
 * @returns Kind.
 */
export function classifyIncoming(msg: Pick<IncomingEmail, 'fromEmail' | 'subject' | 'autoSubmitted' | 'precedence' | 'xAutoResponseSuppress' | 'contentType'>, mailboxEmails: string | string[]): IncomingKind {
     const from = msg.fromEmail.trim().toLowerCase();
     const own = (Array.isArray(mailboxEmails) ? mailboxEmails : [mailboxEmails]).map((e) => e.trim().toLowerCase());
     if (own.includes(from)) return 'own';
     if (BOUNCE_SENDER.test(from) || /multipart\/report/i.test(msg.contentType ?? '') && /delivery-status/i.test(msg.contentType ?? '')) return 'bounce';
     if (msg.autoSubmitted && !/^no$/i.test(msg.autoSubmitted.trim())) return 'auto_reply';
     if (msg.precedence && AUTO_PRECEDENCE.test(msg.precedence.trim())) return 'auto_reply';
     if (msg.xAutoResponseSuppress) return 'auto_reply';
     if (AUTO_SUBJECT.test(msg.subject.trim())) return 'auto_reply';
     return 'reply';
}

/**
 * Finds the enrollment a message belongs to.
 *
 * @param db - Prisma client.
 * @param mailboxId - Mailbox that received it.
 * @param msg - Message.
 * @param kind - Its kind.
 * @returns Enrollment id or null.
 */
async function matchEnrollment(db: Db, mailboxId: string, msg: IncomingEmail, kind: IncomingKind): Promise<string | null> {
     const byThread = msg.threadId ? await db.outreach_messages.findFirst({ where: { mailbox_id: mailboxId, direction: 'out', thread_id: msg.threadId }, select: { enrollment_id: true } }) : null;
     if (byThread) return byThread.enrollment_id;
     const byReply = msg.inReplyTo ? await db.outreach_messages.findFirst({ where: { direction: 'out', rfc_message_id: msg.inReplyTo }, select: { enrollment_id: true } }) : null;
     if (byReply) return byReply.enrollment_id;
     if (kind === 'bounce') {
          const emails = [...new Set(`${msg.subject} ${msg.snippet}`.match(EMAIL_IN_TEXT) ?? [])].filter((e) => !BOUNCE_SENDER.test(e));
          for (const email of emails) {
               const row = await db.outreach_enrollments.findFirst({ where: { mailbox_id: mailboxId, crm_contacts: { email: { equals: email, mode: 'insensitive' } } }, orderBy: { updated_at: 'desc' }, select: { id: true } });
               if (row) return row.id;
          }
     }
     if (kind === 'reply') {
          const row = await db.outreach_enrollments.findFirst({ where: { mailbox_id: mailboxId, status: { in: ['active', 'paused', 'finished'] }, crm_contacts: { email: { equals: msg.fromEmail, mode: 'insensitive' } } }, orderBy: { updated_at: 'desc' }, select: { id: true } });
          if (row) return row.id;
     }
     return null;
}

/**
 * Applies one matched message.
 *
 * @param db - Prisma client.
 * @param mailboxId - Mailbox.
 * @param enrollmentId - Matched enrollment.
 * @param msg - Message.
 * @param kind - Its kind.
 */
async function applyIncoming(db: Db, mailboxId: string, enrollmentId: string, msg: IncomingEmail, kind: Exclude<IncomingKind, 'own'>): Promise<void> {
     const e = await db.outreach_enrollments.findUniqueOrThrow({ where: { id: enrollmentId }, include: { crm_contacts: true, outreach_sequences: { select: { id: true, name: true, workspace_id: true, created_by: true } } } });
     await db.outreach_messages.create({ data: { enrollment_id: e.id, mailbox_id: mailboxId, direction: 'in', kind, provider_message_id: msg.providerMessageId, thread_id: msg.threadId, rfc_message_id: msg.rfcMessageId, subject: msg.subject.slice(0, 500), snippet: msg.snippet.slice(0, 500), body_text: kind === 'reply' ? (msg.text ?? msg.snippet).replace(/\u0000/g, '').slice(0, MAX_BODY_CHARS) : null, created_at: msg.receivedAt } });
     if (kind === 'auto_reply') return;

     const open = ['active', 'paused', 'finished'].includes(e.status);
     if (kind === 'bounce') {
          if (open) await db.outreach_enrollments.update({ where: { id: e.id }, data: { status: 'bounced', next_send_at: null, last_error: msg.snippet.slice(0, 300) || 'Odbicie', updated_at: new Date() } });
          if (e.crm_contacts.email) await addSuppression(db, { workspaceId: e.outreach_sequences.workspace_id, value: e.crm_contacts.email, reason: 'bounced' });
          return;
     }

     if (open) await db.outreach_enrollments.update({ where: { id: e.id }, data: { status: 'replied', next_send_at: null, updated_at: new Date() } });
     const who = [e.crm_contacts.first_name, e.crm_contacts.last_name].filter(Boolean).join(' ') || msg.fromEmail;
     await db.crm_activities.create({ data: { company_id: e.crm_contacts.company_id, contact_id: e.crm_contacts.id, deal_id: e.deal_id, type: 'email', subject: `Odpowiedź (mailing): ${msg.subject}`.slice(0, 300), body: msg.snippet, date: msg.receivedAt, created_by: e.enrolled_by } });
     const recipient = e.enrolled_by ?? e.outreach_sequences.created_by;
     if (recipient) await db.notifications.create({ data: { user_id: recipient, type: 'outreach_reply', message: `${who} odpisał(a) na kampanię ${e.outreach_sequences.name}: ${msg.snippet.slice(0, 140)}`, link: replyPath(e.outreach_sequences.workspace_id, e.id), read: false } });
}

/** Prisma error codes for a value the database refuses (too long, invalid, constraint), not for a failed connection. */
const DATA_ERROR_CODES = new Set(['P2000', 'P2002', 'P2003', 'P2004', 'P2005', 'P2006', 'P2007', 'P2010', 'P2011', 'P2012', 'P2019', 'P2020', 'P2023', 'P2033']);

/**
 * @param err - Error of storing one message.
 * @returns True when the message itself cannot be stored, so a retry would fail the same way.
 */
export function isDataError(err: unknown): boolean {
     if (!(err instanceof Error)) return false;
     if (err.name === 'PrismaClientValidationError') return true;
     return err.name === 'PrismaClientKnownRequestError' && DATA_ERROR_CODES.has(String((err as { code?: unknown }).code));
}

/** Counts of one sync. */
export interface InboxResult {
     replies: number;
     bounces: number;
     autoReplies: number;
}

/**
 * Reads one mailbox and applies what it finds.
 *
 * @param db - Prisma client.
 * @param mailbox - Mailbox row.
 * @param now - Current time.
 * @returns Counts.
 */
export async function syncMailbox(db: Db, mailbox: { id: string; provider: string; email: string; send_as?: string | null; credentials: string | null; sync_cursor: string | null }, now: Date): Promise<InboxResult> {
     const out: InboxResult = { replies: 0, bounces: 0, autoReplies: 0 };
     try {
          const driver = await driverFor(db, mailbox);
          const { messages, cursor } = await driver.fetchNew(mailbox.sync_cursor);
          for (const msg of messages) {
               const kind = classifyIncoming(msg, ownAddresses(mailbox));
               if (kind === 'own') continue;
               const seen = await db.outreach_messages.findFirst({ where: { mailbox_id: mailbox.id, direction: 'in', provider_message_id: msg.providerMessageId }, select: { id: true } });
               if (seen) continue;
               const enrollmentId = await matchEnrollment(db, mailbox.id, msg, kind);
               if (!enrollmentId) continue;
               try {
                    await applyIncoming(db, mailbox.id, enrollmentId, msg, kind);
               } catch (err) {
                    // A passing failure (connection, timeout) is retried with the whole read; only a message the
                    // database refuses for its content is skipped, so it cannot hold the cursor and every later message
                    if (!isDataError(err)) throw err;
                    console.error('[outreach] incoming message skipped', mailbox.email, msg.providerMessageId, err instanceof Error ? err.name : 'error');
                    continue;
               }
               if (kind === 'reply') out.replies += 1;
               else if (kind === 'bounce') out.bounces += 1;
               else out.autoReplies += 1;
          }
          await db.outreach_mailboxes.update({ where: { id: mailbox.id }, data: { sync_cursor: cursor, last_synced_at: now } });
     } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          if (err instanceof MailboxAuthError) await db.outreach_mailboxes.update({ where: { id: mailbox.id }, data: { status: 'disconnected', status_reason: message.slice(0, 500), last_synced_at: now, updated_at: now } });
          else {
               await db.outreach_mailboxes.update({ where: { id: mailbox.id }, data: { last_synced_at: now } });
               console.error('[outreach] inbox sync failed', mailbox.email, message);
          }
     }
     return out;
}

/**
 * Reads every connected mailbox not read in the last {@link SYNC_INTERVAL_MS}.
 *
 * @param db - Prisma client.
 * @param now - Current time.
 * @returns Summed counts.
 */
export async function syncInboxes(db: Db, now: Date): Promise<InboxResult> {
     const due = await db.outreach_mailboxes.findMany({
          where: { status: { in: ['active', 'paused', 'error'] }, credentials: { not: null }, OR: [{ last_synced_at: null }, { last_synced_at: { lte: new Date(now.getTime() - SYNC_INTERVAL_MS) } }] },
          select: { id: true, provider: true, email: true, credentials: true, sync_cursor: true },
     });
     const total: InboxResult = { replies: 0, bounces: 0, autoReplies: 0 };
     for (const mb of due) {
          const r = await syncMailbox(db, mb, now);
          total.replies += r.replies;
          total.bounces += r.bounces;
          total.autoReplies += r.autoReplies;
     }
     return total;
}
