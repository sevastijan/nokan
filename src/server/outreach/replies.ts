/**
 * Replies inbox of a mailing space: the conversations that wait for a person,
 * one conversation with the sent mails and the answers, and what a person
 * decided about it. Nokan never answers by itself.
 *
 * A conversation is one recipient of one campaign (an enrollment). It waits
 * while it has a reply nobody handled; a new reply in the same thread makes it
 * wait again.
 *
 * @module server/outreach/replies
 */

import type { OutreachConsent, OutreachHandleReplyResult, OutreachReplyItem, OutreachReplyList, OutreachReplyOutcome, OutreachReplyThread, OutreachSequenceStatus } from '@/app/types/outreachTypes';
import type { Db, DbOrTx } from '@/server/db/client';
import { badRequest, conflict, notFound } from '@/server/rpc/errors';
import { enrollContacts, recordContactConsent } from '@/server/rpc/procedures/outreachEnrollments';
import { auditOutreach } from './access';
import { WAITING_REPLY } from './replyQueue';
import { isSuppressed } from './suppression';

/** What a person can decide about a reply. */
export const REPLY_OUTCOMES: readonly OutreachReplyOutcome[] = ['consent', 'question', 'refusal'];

/** Most reply messages read for one list. */
const LIST_LIMIT = 1000;

/** Length of the line shown in the list. */
const SNIPPET_CHARS = 140;

/**
 * Address of a thread in Gmail, opened in the mailbox that got the reply. The
 * thread id comes from the provider, so anything that is not a Gmail id gives
 * no link.
 *
 * @param mailbox - Mailbox of the conversation.
 * @param threadId - Provider's thread id.
 * @returns The address, or null.
 */
export function gmailThreadUrl(mailbox: { provider: string; email: string } | null, threadId: string | null): string | null {
     if (!mailbox || mailbox.provider !== 'gmail' || !threadId || !/^[0-9a-f]{6,32}$/i.test(threadId)) return null;
     return `https://mail.google.com/mail/?authuser=${encodeURIComponent(mailbox.email)}#all/${threadId}`;
}

/**
 * @param text - Whole text or stored snippet of a message.
 * @returns One line for the list.
 */
function oneLine(text: string | null): string {
     return (text ?? '').replace(/\s+/g, ' ').trim().slice(0, SNIPPET_CHARS);
}

/**
 * @param contact - First and last name.
 * @returns "Anna Wrona", or an empty string.
 */
function personName(contact: { first_name: string | null; last_name: string | null }): string {
     return [contact.first_name, contact.last_name].filter(Boolean).join(' ');
}

/**
 * @param value - Stored outcome.
 * @returns The outcome, or null for anything unknown.
 */
function asOutcome(value: string | null): OutreachReplyOutcome | null {
     return REPLY_OUTCOMES.includes(value as OutreachReplyOutcome) ? (value as OutreachReplyOutcome) : null;
}

const ITEM_INCLUDE = {
     outreach_sequences: { select: { id: true, name: true, workspace_id: true } },
     crm_contacts: { select: { id: true, first_name: true, last_name: true, email: true, consent_status: true, crm_companies: { select: { id: true, name: true, industry: true } } } },
} as const;

/** A reply message as the list and the conversation read it. */
interface ReplyRow {
     created_at: Date;
     handled_at: Date | null;
     outcome: string | null;
     snippet: string | null;
     body_text: string | null;
}

/**
 * Builds the list entry of a conversation from its replies.
 *
 * @param enrollment - Recipient with contact, company and campaign.
 * @param replies - Its reply messages, newest first; at least one.
 * @returns The entry.
 */
function toItem(enrollment: { id: string; outreach_sequences: { id: string; name: string }; crm_contacts: { first_name: string | null; last_name: string | null; email: string | null; crm_companies: { name: string } } }, replies: ReplyRow[]): OutreachReplyItem {
     const latest = replies[0];
     const waiting = replies.some((r) => !r.handled_at);
     const handled = replies.find((r) => r.handled_at);
     return {
          id: enrollment.id,
          company: enrollment.crm_contacts.crm_companies.name,
          contact: personName(enrollment.crm_contacts),
          email: enrollment.crm_contacts.email,
          snippet: oneLine(latest.body_text ?? latest.snippet),
          received_at: latest.created_at.toISOString(),
          handled_at: waiting ? null : (handled?.handled_at?.toISOString() ?? null),
          outcome: waiting ? null : asOutcome(handled?.outcome ?? null),
          sequence: { id: enrollment.outreach_sequences.id, name: enrollment.outreach_sequences.name },
     };
}

/**
 * Conversations of a space, the newest reply first.
 *
 * @param db - Prisma client.
 * @param workspaceId - Space.
 * @param filter - `open` for those waiting, `all` for every conversation.
 * @returns The conversations and the size of both lists.
 */
export async function listReplies(db: Db, workspaceId: string, filter: 'open' | 'all'): Promise<OutreachReplyList> {
     const rows = await db.outreach_messages.findMany({
          where: { direction: 'in', kind: 'reply', outreach_enrollments: { outreach_sequences: { workspace_id: workspaceId } } },
          orderBy: { created_at: 'desc' },
          take: LIST_LIMIT,
          select: { enrollment_id: true, created_at: true, handled_at: true, outcome: true, snippet: true, body_text: true },
     });
     const byEnrollment = new Map<string, ReplyRow[]>();
     for (const r of rows) byEnrollment.set(r.enrollment_id, [...(byEnrollment.get(r.enrollment_id) ?? []), r]);
     const enrollments = await db.outreach_enrollments.findMany({ where: { id: { in: [...byEnrollment.keys()] } }, include: ITEM_INCLUDE });
     const byId = new Map(enrollments.map((e) => [e.id, e]));
     const items = [...byEnrollment.entries()].flatMap(([id, replies]) => (byId.has(id) ? [toItem(byId.get(id)!, replies)] : []));
     const open = items.filter((i) => !i.handled_at);
     return { items: filter === 'open' ? open : items, counts: { open: open.length, all: items.length } };
}

/**
 * Loads a conversation without its messages, for the access check.
 *
 * @param db - Prisma client.
 * @param enrollmentId - Conversation.
 * @returns The recipient with contact, company, campaign and mailbox.
 * @throws 404 when there is no such recipient.
 */
export async function loadReplyEnrollment(db: Db, enrollmentId: string) {
     const row = await db.outreach_enrollments.findUnique({ where: { id: enrollmentId }, include: { ...ITEM_INCLUDE, outreach_mailboxes: { select: { provider: true, email: true } } } });
     if (!row) throw notFound('Reply not found');
     return row;
}

type ReplyEnrollment = Awaited<ReturnType<typeof loadReplyEnrollment>>;

/**
 * One conversation: the mails the campaign sent and the answers, oldest
 * first. Texts are handed over as stored; the screen shows them as text.
 *
 * @param db - Prisma client.
 * @param enrollment - Recipient from {@link loadReplyEnrollment}.
 * @returns The conversation.
 * @throws 404 when the recipient never answered.
 */
export async function replyThread(db: Db, enrollment: ReplyEnrollment): Promise<OutreachReplyThread> {
     const messages = await db.outreach_messages.findMany({
          where: { enrollment_id: enrollment.id, kind: { in: ['step', 'reply'] } },
          orderBy: { created_at: 'asc' },
          include: { outreach_steps: { select: { position: true } } },
     });
     const replies = messages.filter((m) => m.direction === 'in').reverse();
     if (!replies.length) throw notFound('Reply not found');
     const workspaceId = enrollment.outreach_sequences.workspace_id;
     const offers = await db.outreach_sequences.findMany({ where: { workspace_id: workspaceId, kind: 'offer', status: { not: 'archived' } }, orderBy: { created_at: 'desc' }, select: { id: true, name: true, status: true } });
     const email = enrollment.crm_contacts.email;
     const company = enrollment.crm_contacts.crm_companies;
     return {
          ...toItem(enrollment, replies),
          messages: messages.map((m) => ({
               id: m.id,
               direction: m.direction === 'in' ? 'in' : 'out',
               subject: m.subject,
               body: m.body_text ?? m.snippet ?? '',
               at: m.created_at.toISOString(),
               step: m.direction === 'out' && m.outreach_steps ? m.outreach_steps.position + 1 : null,
          })),
          gmail_url: gmailThreadUrl(enrollment.outreach_mailboxes, enrollment.thread_id ?? replies[0].thread_id),
          company_id: company.id,
          about: company.industry?.trim() || null,
          consent: enrollment.crm_contacts.consent_status as OutreachConsent,
          blocked: enrollment.crm_contacts.consent_status === 'refused' || (!!email && (await isSuppressed(db, workspaceId, email))),
          offers: offers.map((o) => ({ id: o.id, name: o.name, status: o.status as OutreachSequenceStatus })),
     };
}

/**
 * @param date - Moment.
 * @returns "07.12.2026" in Warsaw time.
 */
function shortDate(date: Date): string {
     return date.toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Warsaw' });
}

/**
 * Records a consent given in a reply and adds the contact to an offer campaign.
 *
 * @param tx - Open transaction.
 * @param enrollment - Conversation.
 * @param input - Chosen offer campaign, whether adding to a running one was confirmed, when the reply came, who clicked.
 * @returns Id of the offer campaign.
 */
async function applyConsent(tx: DbOrTx, enrollment: ReplyEnrollment, input: { sequenceId: string | null; confirmed: boolean; repliedAt: Date; userId: string }): Promise<string> {
     const workspaceId = enrollment.outreach_sequences.workspace_id;
     const contact = enrollment.crm_contacts;
     if (!input.sequenceId) throw badRequest('Wybierz kampanię z ofertą albo utwórz jej szkic');
     const offer = await tx.outreach_sequences.findFirst({ where: { id: input.sequenceId, workspace_id: workspaceId, kind: 'offer', status: { not: 'archived' } } });
     if (!offer) throw badRequest('To nie jest kampania z ofertą w tej przestrzeni');
     if (!contact.email) throw badRequest('Kontakt nie ma adresu e-mail');
     if (contact.consent_status === 'refused' || (await isSuppressed(tx, workspaceId, contact.email))) throw badRequest('Ten adres jest na liście blokad. Najpierw go z niej zdejmij.');
     if (offer.status === 'active' && !input.confirmed) throw conflict('Ta kampania już wysyła, więc firma dostanie mail od razu. Potwierdź dodanie.');
     const source = `Odpowiedź na kampanię „${enrollment.outreach_sequences.name}” z ${shortDate(input.repliedAt)}`;
     await recordContactConsent(tx, { workspaceId, contact, status: 'granted', source, at: input.repliedAt, userId: input.userId });
     const result = await enrollContacts(tx, offer, input.userId, [{ contactId: contact.id, variables: (enrollment.variables ?? {}) as Record<string, string> }]);
     const refused = result.skipped.find((s) => s.reason !== 'already_enrolled');
     if (refused) throw badRequest('Nie udało się dodać firmy do kampanii z ofertą');
     return offer.id;
}

/**
 * Applies what a person decided about a conversation and takes it off the
 * waiting list. The recipient row is locked, so two clicks at once handle it
 * once: the second one only learns the stored outcome.
 *
 * - consent: stores the consent with the date of the reply and its source, and
 *   adds the contact to the chosen offer campaign (a running one needs `confirmed`);
 * - question: nothing else, the person answers in their mail program;
 * - refusal: stores the refusal, blocks the address and stops the contact's
 *   campaigns in this space.
 *
 * @param db - Prisma client.
 * @param enrollment - Conversation from {@link loadReplyEnrollment}.
 * @param input - Outcome, offer campaign for a consent, confirmation, who clicked.
 * @returns The outcome now stored and whether it was stored before this call.
 */
export async function handleReply(db: Db, enrollment: ReplyEnrollment, input: { outcome: OutreachReplyOutcome; sequenceId: string | null; confirmed: boolean; userId: string }): Promise<OutreachHandleReplyResult> {
     const workspaceId = enrollment.outreach_sequences.workspace_id;
     return db.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM outreach_enrollments WHERE id = ${enrollment.id}::uuid FOR UPDATE`;
          const waiting = await tx.outreach_messages.findMany({ where: { enrollment_id: enrollment.id, ...WAITING_REPLY }, orderBy: { created_at: 'desc' }, select: { id: true, created_at: true } });
          if (!waiting.length) {
               const last = await tx.outreach_messages.findFirst({ where: { enrollment_id: enrollment.id, direction: 'in', kind: 'reply' }, orderBy: { handled_at: 'desc' }, select: { outcome: true } });
               const stored = asOutcome(last?.outcome ?? null);
               if (!stored) throw notFound('Reply not found');
               return { id: enrollment.id, outcome: stored, already: true, sequence_id: null };
          }
          const repliedAt = waiting[0].created_at;
          let sequenceId: string | null = null;
          if (input.outcome === 'consent') sequenceId = await applyConsent(tx, enrollment, { sequenceId: input.sequenceId, confirmed: input.confirmed, repliedAt, userId: input.userId });
          if (input.outcome === 'refusal') {
               const source = `Odmowa w odpowiedzi na kampanię „${enrollment.outreach_sequences.name}” z ${shortDate(repliedAt)}`;
               await recordContactConsent(tx, { workspaceId, contact: enrollment.crm_contacts, status: 'refused', source, at: repliedAt, userId: input.userId });
          }
          await tx.outreach_messages.updateMany({ where: { id: { in: waiting.map((m) => m.id) } }, data: { handled_at: new Date(), outcome: input.outcome } });
          await auditOutreach(tx, workspaceId, input.userId, 'reply.handled', { enrollment_id: enrollment.id, contact_id: enrollment.crm_contacts.id, outcome: input.outcome, ...(sequenceId ? { sequence_id: sequenceId } : {}) });
          return { id: enrollment.id, outcome: input.outcome, already: false, sequence_id: sequenceId };
     });
}
