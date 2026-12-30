/**
 * Outreach sender. One tick (every minute, see `schedulerLoop.ts`):
 *
 * 0. Reads mailboxes for replies and bounces (`inbox.ts`), so nobody who answered gets a follow-up.
 * 1. Pauses unhealthy active sequences (bounces above 5% or two unsubscribes in a row since start).
 * 2. Under a Postgres advisory lock, plans at most one e-mail per mailbox:
 *    first steps rotate over the sequence's mailbox pool (least used first),
 *    follow-ups stay on the mailbox and thread of the first e-mail. A mailbox
 *    sends only Monday-Friday inside its hours, below its daily limit (rolling
 *    24 h) and after a random gap from its previous e-mail. Planned enrollments
 *    get a lease (next_send_at + 15 min) so a second instance cannot take them.
 * 3. Sends the planned e-mails and records them.
 *
 * @module server/outreach/scheduler
 */

import type { Db } from '@/server/db/client';
import { auditOutreach } from './access';
import { addWorkingDays, inSendingWindow, seededBetween } from './calendar';
import { driverFor, MailboxAuthError } from './drivers';
import { MAX_BODY_CHARS } from './drivers/gmailBody';
import { syncInboxes, type InboxResult } from './inbox';
import type { OutgoingEmail } from './mime';
import { isSuppressed } from './suppression';
import { composeBody, contactVariables, renderTemplate } from './template';
import { unsubscribeUrlFor } from './unsubscribe';
import { senderAddress } from './mailboxes';

/** Advisory lock key of the planner (any constant shared by all instances). */
const LOCK_KEY = 4_815_162_342;
const LEASE_MS = 15 * 60 * 1000;
const RETRY_MS = 30 * 60 * 1000;
const MAX_DUE = 500;
/** Minimum e-mails sent since start before the bounce rate is judged. */
const MIN_SENT_FOR_BOUNCE_RATE = 10;
const MAX_BOUNCE_RATE = 0.05;

/** Outcome of one tick. */
export interface TickResult {
     sent: number;
     failed: number;
     /** Sequences paused by the health check. */
     paused: string[];
     /** Replies, bounces and auto-replies found in the mailboxes. */
     inbox: InboxResult;
}

/** One planned e-mail. */
interface PlanItem {
     enrollmentId: string;
     mailboxId: string;
}

type MailboxRow = Awaited<ReturnType<Db['outreach_mailboxes']['findMany']>>[number];

/**
 * When the sequence was last started (from the audit log), or its creation time.
 *
 * @param db - Prisma client.
 * @param seq - Sequence.
 * @returns Start time.
 */
async function lastStart(db: Db, seq: { id: string; created_at: Date }): Promise<Date> {
     const entry = await db.outreach_audit_log.findFirst({ where: { action: 'sequence.started', details: { path: ['sequence_id'], equals: seq.id } }, orderBy: { created_at: 'desc' }, select: { created_at: true } });
     return entry?.created_at ?? seq.created_at;
}

/**
 * Pauses active sequences whose results since the last start look like a
 * deliverability problem.
 *
 * @param db - Prisma client.
 * @returns Ids of paused sequences.
 */
export async function pauseUnhealthySequences(db: Db): Promise<string[]> {
     const paused: string[] = [];
     const sequences = await db.outreach_sequences.findMany({ where: { status: 'active' }, select: { id: true, name: true, workspace_id: true, created_at: true } });
     for (const seq of sequences) {
          const since = await lastStart(db, seq);
          const sent = await db.outreach_messages.count({ where: { direction: 'out', created_at: { gte: since }, outreach_enrollments: { sequence_id: seq.id } } });
          const bounced = await db.outreach_enrollments.count({ where: { sequence_id: seq.id, status: 'bounced', updated_at: { gte: since } } });
          const lastOutcomes = await db.outreach_enrollments.findMany({ where: { sequence_id: seq.id, status: { in: ['replied', 'bounced', 'unsubscribed'] }, updated_at: { gte: since } }, orderBy: { updated_at: 'desc' }, take: 2, select: { status: true } });
          let reason: string | null = null;
          if (sent >= MIN_SENT_FOR_BOUNCE_RATE && bounced / sent > MAX_BOUNCE_RATE) reason = `odbicia ${bounced}/${sent}`;
          else if (lastOutcomes.length === 2 && lastOutcomes.every((o) => o.status === 'unsubscribed')) reason = 'dwa wypisy z rzędu';
          if (!reason) continue;
          await db.outreach_sequences.update({ where: { id: seq.id }, data: { status: 'paused', updated_at: new Date() } });
          await auditOutreach(db, seq.workspace_id, null, 'sequence.auto_paused', { name: seq.name, sequence_id: seq.id, reason });
          paused.push(seq.id);
     }
     return paused;
}

/**
 * Plans e-mails for this tick and leases them.
 *
 * @param db - Prisma client.
 * @param now - Current time.
 * @returns Planned e-mails (empty when another instance holds the lock).
 */
export async function planSends(db: Db, now: Date): Promise<PlanItem[]> {
     return db.$transaction(async (tx) => {
          const [{ locked }] = await tx.$queryRaw<Array<{ locked: boolean }>>`SELECT pg_try_advisory_xact_lock(${LOCK_KEY}::bigint) AS locked`;
          if (!locked) return [];

          const due = await tx.outreach_enrollments.findMany({
               where: { status: 'active', outreach_sequences: { status: 'active' }, OR: [{ next_send_at: null }, { next_send_at: { lte: now } }] },
               orderBy: [{ next_send_at: { sort: 'asc', nulls: 'first' } }, { created_at: 'asc' }],
               take: MAX_DUE,
               include: { outreach_sequences: { include: { sequence_mailboxes: true, _count: { select: { outreach_steps: true } } } } },
          });
          if (!due.length) return [];

          const mailboxIds = new Set<string>();
          for (const e of due) {
               if (e.mailbox_id) mailboxIds.add(e.mailbox_id);
               for (const p of e.outreach_sequences.sequence_mailboxes) mailboxIds.add(p.mailbox_id);
          }
          const mailboxes = new Map((await tx.outreach_mailboxes.findMany({ where: { id: { in: [...mailboxIds] } } })).map((m) => [m.id, m]));
          const dayAgo = new Date(now.getTime() - 24 * 3600 * 1000);
          const sentToday = new Map((await tx.outreach_messages.groupBy({ by: ['mailbox_id'], where: { direction: 'out', mailbox_id: { in: [...mailboxIds] }, created_at: { gte: dayAgo } }, _count: { _all: true } })).map((r) => [r.mailbox_id!, r._count._all]));
          const lastSent = new Map<string, { id: string; created_at: Date }>();
          for (const id of mailboxIds) {
               const last = await tx.outreach_messages.findFirst({ where: { direction: 'out', mailbox_id: id }, orderBy: { created_at: 'desc' }, select: { id: true, created_at: true } });
               if (last) lastSent.set(id, last);
          }

          const used = new Set<string>();
          /** @returns Whether the mailbox may send for this sequence now. */
          const usable = (mb: MailboxRow | undefined, seq: { min_gap_seconds: number; max_gap_seconds: number; skip_holidays: boolean }): mb is MailboxRow => {
               if (!mb || used.has(mb.id) || mb.status !== 'active') return false;
               if (!inSendingWindow(now, mb, seq.skip_holidays)) return false;
               if ((sentToday.get(mb.id) ?? 0) >= mb.daily_limit) return false;
               const last = lastSent.get(mb.id);
               if (last && now.getTime() - last.created_at.getTime() < seededBetween(last.id, seq.min_gap_seconds, seq.max_gap_seconds) * 1000) return false;
               return true;
          };

          const plan: PlanItem[] = [];
          for (const e of due) {
               const seq = e.outreach_sequences;
               if (e.next_step >= seq._count.outreach_steps) {
                    await tx.outreach_enrollments.update({ where: { id: e.id }, data: { status: 'finished', next_send_at: null, updated_at: now } });
                    continue;
               }
               let mailbox: MailboxRow | undefined;
               if (e.next_step > 0) {
                    if (!e.mailbox_id) {
                         await tx.outreach_enrollments.update({ where: { id: e.id }, data: { status: 'failed', last_error: 'Skrzynka pierwszego maila została odpięta', next_send_at: null, updated_at: now } });
                         continue;
                    }
                    const own = mailboxes.get(e.mailbox_id);
                    if (usable(own, seq)) mailbox = own;
               } else {
                    mailbox = seq.sequence_mailboxes
                         .map((p) => mailboxes.get(p.mailbox_id))
                         .filter((m): m is MailboxRow => usable(m, seq))
                         .sort((a, b) => (sentToday.get(a.id) ?? 0) - (sentToday.get(b.id) ?? 0))[0];
               }
               if (!mailbox) continue;
               used.add(mailbox.id);
               plan.push({ enrollmentId: e.id, mailboxId: mailbox.id });
               await tx.outreach_enrollments.update({ where: { id: e.id }, data: { next_send_at: new Date(now.getTime() + LEASE_MS) } });
          }
          return plan;
     }, { timeout: 30_000 });
}

/**
 * Sends one planned e-mail and moves the enrollment to its next step.
 *
 * @param db - Prisma client.
 * @param item - Planned e-mail.
 * @param now - Current time.
 * @returns Whether an e-mail went out.
 */
export async function sendPlanned(db: Db, item: PlanItem, now: Date): Promise<boolean> {
     const e = await db.outreach_enrollments.findUnique({
          where: { id: item.enrollmentId },
          include: {
               crm_contacts: { include: { crm_companies: { select: { name: true } } } },
               outreach_sequences: { include: { outreach_workspaces: true, outreach_steps: { orderBy: { position: 'asc' } } } },
               outreach_messages: { where: { direction: 'out' }, orderBy: { created_at: 'asc' }, select: { rfc_message_id: true } },
          },
     });
     const mailbox = await db.outreach_mailboxes.findUnique({ where: { id: item.mailboxId } });
     if (!e || !mailbox || e.status !== 'active') return false;
     const seq = e.outreach_sequences;
     const ws = seq.outreach_workspaces;
     const contact = e.crm_contacts;
     const step = seq.outreach_steps[e.next_step];
     /** Ends or holds the enrollment without sending. */
     const stop = (status: string, lastError: string | null) => db.outreach_enrollments.update({ where: { id: e.id }, data: { status, last_error: lastError, next_send_at: null, updated_at: now } });

     if (!step) {
          await stop('finished', null);
          return false;
     }
     if (!contact.email) {
          await stop('failed', 'Kontakt nie ma adresu e-mail');
          return false;
     }
     if (contact.consent_status === 'refused' || (await isSuppressed(db, seq.workspace_id, contact.email))) {
          await stop('unsubscribed', null);
          return false;
     }
     if (seq.kind === 'offer' && contact.consent_status !== 'granted') {
          await stop('paused', 'Brak zgody na informację handlową');
          return false;
     }

     const vars = contactVariables({ ...contact, company: contact.crm_companies }, e.variables as Record<string, unknown>);
     const subject = renderTemplate(seq.outreach_steps[0].subject, vars);
     const ownSubject = renderTemplate(step.subject, vars);
     const body = renderTemplate(step.body, vars);
     const missing = [...new Set([...ownSubject.missing, ...body.missing])];
     if (missing.length) {
          await stop('paused', `Brak wartości zmiennych: ${missing.join(', ')}`);
          return false;
     }

     const reply = e.next_step > 0 && step.mode === 'reply';
     const chain = e.outreach_messages.map((m) => m.rfc_message_id).filter((id): id is string => !!id);
     const unsubscribeUrl = unsubscribeUrlFor(e.id);
     const mail: OutgoingEmail = {
          from: senderAddress(mailbox),
          to: { email: contact.email, name: [contact.first_name, contact.last_name].filter(Boolean).join(' ') || null },
          subject: reply ? subject.text : ownSubject.text,
          text: composeBody(body.text, { signature: mailbox.signature, legalFooter: ws.legal_footer, privacyUrl: ws.privacy_url, unsubscribeUrl }),
          inReplyTo: reply ? (chain.at(-1) ?? null) : null,
          references: reply ? chain : [],
          threadId: reply ? e.thread_id : null,
          unsubscribeUrl,
     };

     try {
          const driver = await driverFor(db, mailbox);
          const sent = await driver.send(mail);
          const next = seq.outreach_steps[e.next_step + 1];
          await db.$transaction([
               db.outreach_messages.create({ data: { enrollment_id: e.id, step_id: step.id, mailbox_id: mailbox.id, direction: 'out', kind: 'step', provider_message_id: sent.providerMessageId, thread_id: sent.threadId, rfc_message_id: sent.rfcMessageId, subject: mail.subject, snippet: body.text.slice(0, 200), body_text: body.text.slice(0, MAX_BODY_CHARS), created_at: now } }),
               db.outreach_enrollments.update({
                    where: { id: e.id },
                    data: {
                         mailbox_id: mailbox.id,
                         thread_id: e.thread_id ?? sent.threadId,
                         next_step: e.next_step + 1,
                         status: next ? 'active' : 'finished',
                         next_send_at: next ? addWorkingDays(now, next.delay_days, mailbox.timezone, seq.skip_holidays) : null,
                         last_error: null,
                         updated_at: now,
                    },
               }),
          ]);
          return true;
     } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          if (err instanceof MailboxAuthError) {
               await db.outreach_mailboxes.update({ where: { id: mailbox.id }, data: { status: 'disconnected', status_reason: message.slice(0, 500), updated_at: now } });
          }
          await db.outreach_enrollments.update({ where: { id: e.id }, data: { last_error: message.slice(0, 500), next_send_at: new Date(now.getTime() + RETRY_MS), updated_at: now } });
          return false;
     }
}

/**
 * One scheduler tick.
 *
 * @param db - Prisma client.
 * @param now - Current time (tests pass a fixed one).
 * @returns What happened.
 */
export async function runOutreachTick(db: Db, now = new Date()): Promise<TickResult> {
     const inbox = await syncInboxes(db, now);
     const paused = await pauseUnhealthySequences(db);
     const plan = await planSends(db, now);
     let sent = 0;
     for (const item of plan) {
          if (await sendPlanned(db, item, now)) sent += 1;
     }
     return { sent, failed: plan.length - sent, paused, inbox };
}
