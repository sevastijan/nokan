/**
 * Saving researched companies to the CRM by tax id (NIP), for agents working
 * through MCP (NG-104). Unlike the lead intake (`crmLeads.ts`) it creates no
 * deal and sends no mail: it only keeps `crm_companies`, `crm_contacts` and a
 * research note in `crm_activities` free of duplicates.
 *
 * Callers validate and normalise the input and check access to the CRM.
 *
 * @module server/services/crmCompanyUpsert
 */

import type { Db } from '@/server/db/client';
import type { Prisma } from '@/generated/prisma/client';

/** Company columns the upsert may set. */
export const UPSERT_COMPANY_FIELDS = ['name', 'address', 'domain', 'phone', 'email', 'industry'] as const;

/** Contact of a company to save; at least an e-mail or a last name is expected. */
export interface CompanyContactInput {
     first_name?: string;
     last_name?: string;
     /** Lower-cased address. */
     email?: string;
     phone?: string;
     position?: string;
}

/** Company to save. */
export interface CompanyUpsertInput {
     /** Ten digits. */
     nip: string;
     name: string;
     address?: string;
     /** Bare host name. */
     domain?: string;
     phone?: string;
     email?: string;
     industry?: string;
     /** Added to the company's notes unless they already contain it. */
     notes?: string;
     contacts?: CompanyContactInput[];
     /** Stored as an activity of type "note". */
     researchNote?: string;
}

/** Company as returned to agents. */
export interface CrmCompanySummary {
     id: string;
     name: string;
     nip: string | null;
     domain: string | null;
     contact_count: number;
}

/** Outcome of an upsert. */
export interface CompanyUpsertResult {
     company: CrmCompanySummary;
     /** False when a company with this NIP already existed. */
     created: boolean;
     /** One entry per contact sent, in order. */
     contacts: Array<{ id: string; email: string | null; created: boolean }>;
     note_id: string | null;
}

const SUMMARY_SELECT = { id: true, name: true, nip: true, domain: true, _count: { select: { crm_contacts: true } } } as const;

/**
 * @param row - Company row with its contact count.
 * @returns Summary.
 */
function toSummary(row: { id: string; name: string; nip: string | null; domain: string | null; _count: { crm_contacts: number } }): CrmCompanySummary {
     return { id: row.id, name: row.name, nip: row.nip, domain: row.domain, contact_count: row._count.crm_contacts };
}

/**
 * Companies whose name contains the query or whose NIP contains its digits.
 *
 * @param db - Prisma client.
 * @param query - Part of a name, or a NIP in any notation.
 * @param limit - Most rows returned.
 * @returns Companies ordered by name.
 */
export async function findCompanies(db: Db, query: string, limit: number): Promise<CrmCompanySummary[]> {
     const digits = query.replace(/^PL/i, '').replace(/[\s.-]/g, '');
     const where: Prisma.crm_companiesWhereInput = {
          OR: [{ name: { contains: query, mode: 'insensitive' } }, ...(/^\d{3,10}$/.test(digits) ? [{ nip: { contains: digits } }] : [])],
     };
     const rows = await db.crm_companies.findMany({ where, orderBy: [{ name: 'asc' }, { id: 'asc' }], take: limit, select: SUMMARY_SELECT });
     return rows.map(toSummary);
}

/**
 * Company notes with a new note added, unless it is already there.
 *
 * @param current - Notes stored so far.
 * @param added - Note to add.
 * @returns Notes to store.
 */
function mergeNotes(current: string | null, added: string): string {
     if (!current?.trim()) return added;
     return current.includes(added) ? current : `${current}\n\n${added}`;
}

/**
 * Finds the contact of a company matching the input (by e-mail, otherwise by
 * full name when one side has no address) and fills its empty fields, or
 * creates it. Values already stored are never overwritten.
 *
 * @param tx - Transaction client.
 * @param companyId - The company.
 * @param input - Contact to save.
 * @returns Contact id, e-mail and whether it was created.
 */
async function saveContact(tx: Prisma.TransactionClient, companyId: string, input: CompanyContactInput): Promise<{ id: string; email: string | null; created: boolean }> {
     const first = input.first_name ?? '';
     const last = input.last_name ?? '';
     const byEmail = input.email ? await tx.crm_contacts.findFirst({ where: { company_id: companyId, email: { equals: input.email, mode: 'insensitive' } }, orderBy: { created_at: 'asc' } }) : null;
     const byName =
          byEmail || !last
               ? null
               : await tx.crm_contacts.findFirst({
                      where: { company_id: companyId, first_name: { equals: first, mode: 'insensitive' }, last_name: { equals: last, mode: 'insensitive' }, ...(input.email ? { email: null } : {}) },
                      orderBy: { created_at: 'asc' },
                 });
     const existing = byEmail ?? byName;
     if (!existing) {
          const row = await tx.crm_contacts.create({ data: { company_id: companyId, first_name: first, last_name: last, email: input.email ?? null, phone: input.phone ?? null, position: input.position ?? null } });
          return { id: row.id, email: row.email, created: true };
     }
     const fill: Prisma.crm_contactsUpdateInput = {};
     if (!existing.first_name && first) fill.first_name = first;
     if (!existing.last_name && last) fill.last_name = last;
     if (!existing.email && input.email) fill.email = input.email;
     if (!existing.phone && input.phone) fill.phone = input.phone;
     if (!existing.position && input.position) fill.position = input.position;
     if (Object.keys(fill).length) await tx.crm_contacts.update({ where: { id: existing.id }, data: { ...fill, updated_at: new Date() } });
     return { id: existing.id, email: existing.email ?? input.email ?? null, created: false };
}

/**
 * Creates the company with this NIP or updates the existing one (the fields
 * sent replace the stored ones; notes are added), saves its contacts without
 * duplicates and stores the research note as an activity. One transaction; a
 * lock on the NIP keeps parallel calls from creating the company twice.
 *
 * @param db - Prisma client.
 * @param userId - Author of new rows.
 * @param input - Validated company.
 * @returns What was saved.
 */
export async function upsertCompanyByNip(db: Db, userId: string, input: CompanyUpsertInput): Promise<CompanyUpsertResult> {
     return db.$transaction(async (tx) => {
          // crm_companies.nip has no unique index, so serialise writers of one NIP until commit
          await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`crm-company-nip:${input.nip}`}))::text`;
          const existing = await tx.crm_companies.findFirst({ where: { nip: input.nip }, orderBy: [{ created_at: 'asc' }, { id: 'asc' }], select: { id: true, notes: true } });

          const fields: Record<string, string> = {};
          for (const key of UPSERT_COMPANY_FIELDS) if (input[key] !== undefined) fields[key] = input[key];
          const notes = input.notes === undefined ? undefined : mergeNotes(existing?.notes ?? null, input.notes);

          const companyId = existing
               ? (await tx.crm_companies.update({ where: { id: existing.id }, data: { ...fields, ...(notes === undefined ? {} : { notes }), updated_at: new Date() }, select: { id: true } })).id
               : (await tx.crm_companies.create({ data: { ...fields, name: input.name, nip: input.nip, notes: notes ?? null, created_by: userId }, select: { id: true } })).id;

          const contacts: CompanyUpsertResult['contacts'] = [];
          for (const contact of input.contacts ?? []) contacts.push(await saveContact(tx, companyId, contact));

          const note = input.researchNote
               ? await tx.crm_activities.create({ data: { company_id: companyId, type: 'note', subject: 'Research', body: input.researchNote, created_by: userId }, select: { id: true } })
               : null;

          const company = await tx.crm_companies.findUniqueOrThrow({ where: { id: companyId }, select: SUMMARY_SELECT });
          return { company: toSummary(company), created: !existing, contacts, note_id: note?.id ?? null };
     });
}
