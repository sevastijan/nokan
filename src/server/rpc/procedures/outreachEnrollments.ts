/**
 * Recipients of outreach sequences: CRM contacts offered for enrollment, adding
 * them (from CRM or a pasted list), per-recipient variables, pause / resume /
 * remove and the consent status used by offer sequences (art. 398 PKE).
 *
 * @module server/rpc/procedures/outreachEnrollments
 */

import type { OutreachConsent, OutreachContactOption, OutreachEnrollment, OutreachEnrollmentStatus, OutreachEnrollResult, OutreachImportRow, OutreachSkipReason } from '@/app/types/outreachTypes';
import { procedure } from '../procedure';
import { badRequest, notFound } from '../errors';
import type { Db, DbOrTx } from '@/server/db/client';
import type { CurrentUser } from '@/server/auth/current-user';
import { assertOutreachRole, auditOutreach, requireId } from '@/server/outreach/access';
import { WAITING_REPLY } from '@/server/outreach/replyQueue';
import { addSuppression, normaliseEmail, suppressedAmong } from '@/server/outreach/suppression';
import { loadSequence } from './outreachSequences';

const CONSENTS: OutreachConsent[] = ['none', 'asked', 'granted', 'refused'];
const MAX_BATCH = 500;
const MAX_VARIABLES = 20;
const VAR_NAME = /^[a-z_][a-z0-9_]{0,39}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Validates per-recipient variables.
 *
 * @param raw - Object of name to value.
 * @returns Clean string map.
 */
export function cleanVariables(raw: unknown): Record<string, string> {
     if (raw === undefined || raw === null) return {};
     if (typeof raw !== 'object' || Array.isArray(raw)) throw badRequest('Zmienne muszą być obiektem');
     const entries = Object.entries(raw as Record<string, unknown>);
     if (entries.length > MAX_VARIABLES) throw badRequest(`Najwyżej ${MAX_VARIABLES} zmiennych na odbiorcę`);
     const out: Record<string, string> = {};
     for (const [name, value] of entries) {
          if (!VAR_NAME.test(name)) throw badRequest(`Nieprawidłowa nazwa zmiennej: ${name.slice(0, 40)}`);
          out[name] = String(value ?? '').slice(0, 1000);
     }
     return out;
}

/**
 * Loads an enrollment and checks the caller's role in its space.
 *
 * @param db - Prisma client.
 * @param user - Caller.
 * @param id - Enrollment id.
 * @returns Enrollment with its sequence.
 */
async function loadEnrollment(db: Db, user: CurrentUser, id: unknown) {
     const row = await db.outreach_enrollments.findUnique({ where: { id: requireId(id, 'enrollment id') }, include: { outreach_sequences: true } });
     if (!row) throw notFound('Recipient not found');
     await assertOutreachRole(db, user, row.outreach_sequences.workspace_id, 'sender');
     return row;
}

/**
 * Adds contacts to a sequence, skipping those that may not get it.
 *
 * @param db - Prisma client or an open transaction.
 * @param seq - Sequence row.
 * @param userId - Who enrolls.
 * @param items - Contacts with their variables.
 * @returns Added count and skipped contacts with reasons.
 */
export async function enrollContacts(db: DbOrTx, seq: { id: string; workspace_id: string; kind: string }, userId: string, items: Array<{ contactId: string; variables: Record<string, string> }>): Promise<OutreachEnrollResult> {
     const skipped: OutreachEnrollResult['skipped'] = [];
     const ids = [...new Set(items.map((i) => i.contactId))];
     const contacts = await db.crm_contacts.findMany({ where: { id: { in: ids } }, select: { id: true, email: true, consent_status: true } });
     const byId = new Map(contacts.map((c) => [c.id, c]));
     const existing = new Set((await db.outreach_enrollments.findMany({ where: { sequence_id: seq.id, contact_id: { in: ids } }, select: { contact_id: true } })).map((e) => e.contact_id));
     const suppressed = await suppressedAmong(db, seq.workspace_id, contacts.map((c) => c.email ?? '').filter(Boolean));
     const seen = new Set<string>();
     const toCreate: Array<{ contactId: string; variables: Record<string, string> }> = [];
     for (const item of items) {
          const c = byId.get(item.contactId);
          const skip = (reason: OutreachSkipReason) => skipped.push({ contactId: item.contactId, email: c?.email ?? null, reason });
          if (!c) skip('not_found');
          else if (!c.email || !EMAIL.test(c.email.trim())) skip('no_email');
          else if (existing.has(c.id) || seen.has(c.id)) skip('already_enrolled');
          else if (suppressed.has(normaliseEmail(c.email).email) || c.consent_status === 'refused') skip('suppressed');
          else if (seq.kind === 'offer' && c.consent_status !== 'granted') skip('no_consent');
          else {
               seen.add(c.id);
               toCreate.push(item);
          }
     }
     if (toCreate.length) {
          await db.outreach_enrollments.createMany({ data: toCreate.map((i) => ({ sequence_id: seq.id, contact_id: i.contactId, variables: i.variables, enrolled_by: userId })), skipDuplicates: true });
          await auditOutreach(db, seq.workspace_id, userId, 'enrollment.added', { sequence_id: seq.id, count: toCreate.length });
     }
     return { added: toCreate.length, skipped };
}

/**
 * Finds or creates CRM companies and contacts for pasted rows.
 *
 * @param db - Prisma client.
 * @param userId - Author of new CRM rows.
 * @param rows - Pasted rows.
 * @returns Contact ids with variables, and rows rejected for a bad address.
 */
async function upsertImportRows(db: Db, userId: string, rows: OutreachImportRow[]) {
     const items: Array<{ contactId: string; variables: Record<string, string> }> = [];
     const rejected: OutreachEnrollResult['skipped'] = [];
     const companies = new Map<string, string>();
     for (const raw of rows) {
          const email = String(raw?.email ?? '').trim();
          const companyName = String(raw?.company ?? '').trim().slice(0, 200);
          if (!EMAIL.test(email)) {
               rejected.push({ contactId: null, email: email || null, reason: 'no_email' });
               continue;
          }
          const variables = cleanVariables(raw.variables);
          const contact = await db.crm_contacts.findFirst({ where: { email: { equals: email, mode: 'insensitive' } }, select: { id: true } });
          if (contact) {
               items.push({ contactId: contact.id, variables });
               continue;
          }
          const name = companyName || normaliseEmail(email).domain;
          let companyId = companies.get(name.toLowerCase());
          if (!companyId) {
               const company = (await db.crm_companies.findFirst({ where: { name: { equals: name, mode: 'insensitive' } }, select: { id: true } })) ?? (await db.crm_companies.create({ data: { name, domain: normaliseEmail(email).domain, created_by: userId }, select: { id: true } }));
               companyId = company.id;
               companies.set(name.toLowerCase(), companyId);
          }
          const created = await db.crm_contacts.create({ data: { company_id: companyId, first_name: String(raw.first_name ?? '').trim().slice(0, 100), last_name: String(raw.last_name ?? '').trim().slice(0, 100), email }, select: { id: true } });
          items.push({ contactId: created.id, variables });
     }
     return { items, rejected };
}

/**
 * Stores a contact's consent to commercial e-mail with its date and source. A
 * refusal also puts the address on the space's block list and stops the
 * contact's campaigns there. Either answer also settles the contact's replies
 * that wait in the space's inbox, so a consent noted by hand does not leave a
 * reply "to handle". Written to the audit log.
 *
 * @param db - Prisma client or an open transaction.
 * @param input - Space, contact, new status, where the consent came from, when it was given and who recorded it.
 */
export async function recordContactConsent(db: DbOrTx, input: { workspaceId: string; contact: { id: string; email: string | null }; status: OutreachConsent; source: string; at: Date; userId: string }): Promise<void> {
     const { workspaceId, contact, status, userId } = input;
     await db.crm_contacts.update({ where: { id: contact.id }, data: { consent_status: status, consent_at: status === 'none' ? null : input.at, consent_source: input.source.slice(0, 200), updated_at: new Date() } });
     if (status === 'refused' && contact.email) {
          await addSuppression(db, { workspaceId, value: contact.email, reason: 'refused', userId });
          await db.outreach_enrollments.updateMany({ where: { contact_id: contact.id, status: { in: ['active', 'paused'] }, outreach_sequences: { workspace_id: workspaceId } }, data: { status: 'unsubscribed', next_send_at: null, updated_at: new Date() } });
     }
     if (status === 'granted' || status === 'refused') {
          await db.outreach_messages.updateMany({
               where: { ...WAITING_REPLY, outreach_enrollments: { contact_id: contact.id, outreach_sequences: { workspace_id: workspaceId } } },
               data: { handled_at: new Date(), outcome: status === 'granted' ? 'consent' : 'refusal' },
          });
     }
     await auditOutreach(db, workspaceId, userId, 'contact.consent', { contact_id: contact.id, status });
}

export const outreachEnrollmentProcedures = {
     /** CRM contacts with consent, suppression and enrollment flags (senders). */
     getOutreachContactOptions: procedure<{ sequenceId: string; query?: string }, OutreachContactOption[]>(async ({ db, user }, { sequenceId, query }) => {
          const seq = await loadSequence(db, user, sequenceId, 'sender');
          const q = String(query ?? '').trim().slice(0, 100);
          const where = q ? { OR: [{ first_name: { contains: q, mode: 'insensitive' as const } }, { last_name: { contains: q, mode: 'insensitive' as const } }, { email: { contains: q, mode: 'insensitive' as const } }, { crm_companies: { name: { contains: q, mode: 'insensitive' as const } } }] } : {};
          const rows = await db.crm_contacts.findMany({ where, take: 300, orderBy: [{ crm_companies: { name: 'asc' } }, { last_name: 'asc' }], select: { id: true, first_name: true, last_name: true, email: true, position: true, consent_status: true, crm_companies: { select: { id: true, name: true } } } });
          const enrolled = new Set((await db.outreach_enrollments.findMany({ where: { sequence_id: seq.id, contact_id: { in: rows.map((r) => r.id) } }, select: { contact_id: true } })).map((e) => e.contact_id));
          const suppressed = await suppressedAmong(db, seq.workspace_id, rows.map((r) => r.email ?? '').filter(Boolean));
          return rows.map((r) => ({
               id: r.id,
               first_name: r.first_name,
               last_name: r.last_name,
               email: r.email,
               position: r.position,
               company: r.crm_companies,
               consent_status: r.consent_status as OutreachConsent,
               suppressed: !!r.email && suppressed.has(normaliseEmail(r.email).email),
               enrolled: enrolled.has(r.id),
          }));
     }),

     /** Adds CRM contacts to a sequence (senders). */
     enrollOutreachContacts: procedure<{ sequenceId: string; contacts: Array<{ contactId: string; variables?: Record<string, string> }> }, OutreachEnrollResult>(async ({ db, user }, { sequenceId, contacts }) => {
          const seq = await loadSequence(db, user, sequenceId, 'sender');
          if (seq.status === 'archived') throw badRequest('Kampania jest zarchiwizowana');
          if (!Array.isArray(contacts) || contacts.length === 0) throw badRequest('Wybierz kontakty');
          if (contacts.length > MAX_BATCH) throw badRequest(`Najwyżej ${MAX_BATCH} kontaktów naraz`);
          const items = contacts.map((c) => ({ contactId: requireId(c?.contactId, 'contact id'), variables: cleanVariables(c?.variables) }));
          return enrollContacts(db, seq, user.id, items);
     }),

     /** Adds a pasted list: creates missing CRM companies and contacts, then enrolls (senders). */
     importOutreachRecipients: procedure<{ sequenceId: string; rows: OutreachImportRow[] }, OutreachEnrollResult>(async ({ db, user }, { sequenceId, rows }) => {
          const seq = await loadSequence(db, user, sequenceId, 'sender');
          if (seq.status === 'archived') throw badRequest('Kampania jest zarchiwizowana');
          if (!Array.isArray(rows) || rows.length === 0) throw badRequest('Lista jest pusta');
          if (rows.length > MAX_BATCH) throw badRequest(`Najwyżej ${MAX_BATCH} wierszy naraz`);
          const { items, rejected } = await upsertImportRows(db, user.id, rows);
          const result = items.length ? await enrollContacts(db, seq, user.id, items) : { added: 0, skipped: [] };
          return { added: result.added, skipped: [...rejected, ...result.skipped] };
     }),

     /** Recipients of a sequence (viewers and up). */
     getOutreachEnrollments: procedure<string, OutreachEnrollment[]>(async ({ db, user }, sequenceId) => {
          const seq = await loadSequence(db, user, sequenceId, 'viewer');
          const rows = await db.outreach_enrollments.findMany({
               where: { sequence_id: seq.id },
               orderBy: [{ created_at: 'asc' }, { crm_contacts: { last_name: 'asc' } }, { crm_contacts: { first_name: 'asc' } }],
               include: {
                    outreach_mailboxes: { select: { email: true } },
                    crm_contacts: { select: { id: true, first_name: true, last_name: true, email: true, position: true, consent_status: true, crm_companies: { select: { id: true, name: true } } } },
                    _count: { select: { outreach_messages: { where: { direction: 'out' } } } },
               },
          });
          return rows.map((r) => ({
               id: r.id,
               sequence_id: r.sequence_id,
               status: r.status as OutreachEnrollmentStatus,
               next_step: r.next_step,
               next_send_at: r.next_send_at?.toISOString() ?? null,
               last_error: r.last_error,
               variables: (r.variables ?? {}) as Record<string, string>,
               mailbox_email: r.outreach_mailboxes?.email ?? null,
               sent_count: r._count.outreach_messages,
               created_at: r.created_at.toISOString(),
               contact: { id: r.crm_contacts.id, first_name: r.crm_contacts.first_name, last_name: r.crm_contacts.last_name, email: r.crm_contacts.email, position: r.crm_contacts.position, consent_status: r.crm_contacts.consent_status as OutreachConsent, company: r.crm_contacts.crm_companies },
          }));
     }),

     /** Changes variables of a recipient or pauses / resumes it (senders). */
     updateOutreachEnrollment: procedure<{ id: string; data: { variables?: Record<string, string>; status?: 'active' | 'paused' } }, { id: string }>(async ({ db, user }, { id, data }) => {
          const row = await loadEnrollment(db, user, id);
          const patch: { variables?: Record<string, string>; status?: string; updated_at: Date } = { updated_at: new Date() };
          if (data?.variables !== undefined) patch.variables = cleanVariables(data.variables);
          if (data?.status !== undefined) {
               if (!['active', 'paused'].includes(data.status)) throw badRequest('Nieznany status');
               if (!['active', 'paused'].includes(row.status)) throw badRequest('Ten odbiorca zakończył kampanię');
               patch.status = data.status;
          }
          await db.outreach_enrollments.update({ where: { id: row.id }, data: patch });
          return { id: row.id };
     }),

     /** Removes a recipient that got no e-mail yet (senders). */
     removeOutreachEnrollment: procedure<string, { id: string }>(async ({ db, user }, id) => {
          const row = await loadEnrollment(db, user, id);
          const sent = await db.outreach_messages.count({ where: { enrollment_id: row.id, direction: 'out' } });
          if (sent > 0) throw badRequest('Do tego odbiorcy poszedł już mail. Wstrzymaj go zamiast usuwać.');
          await db.outreach_enrollments.delete({ where: { id: row.id } });
          await auditOutreach(db, row.outreach_sequences.workspace_id, user.id, 'enrollment.removed', { sequence_id: row.sequence_id, contact_id: row.contact_id });
          return { id: row.id };
     }),

     /**
      * Records a contact's consent to commercial e-mail. A refusal also puts the
      * address on the space's suppression list and stops its sequences there.
      */
     setOutreachContactConsent: procedure<{ workspaceId: string; contactId: string; status: OutreachConsent; source?: string }, { id: string; consent_status: OutreachConsent }>(async ({ db, user }, { workspaceId, contactId, status, source }) => {
          await assertOutreachRole(db, user, workspaceId, 'sender');
          if (!CONSENTS.includes(status)) throw badRequest('Nieznany status zgody');
          const contact = await db.crm_contacts.findUnique({ where: { id: requireId(contactId, 'contact id') }, select: { id: true, email: true } });
          if (!contact) throw notFound('Contact not found');
          await recordContactConsent(db, { workspaceId, contact, status, source: String(source ?? 'manual'), at: new Date(), userId: user.id });
          return { id: contact.id, consent_status: status };
     }),
};
