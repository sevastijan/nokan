/* eslint-disable @typescript-eslint/no-explicit-any -- row mappers take Prisma rows with varying includes */
/**
 * CRM: companies, contacts, deals (with partners, contacts and board link),
 * activities, exchange rates and deal sources. Workspace owners only, as in the UI.
 *
 * @module server/rpc/procedures/crm
 */

import type { ContactOutcome, ContactOutcomePrevious, ContactOutcomeResult, CrmActivity, CrmCompany, CrmContact, CrmDeal, CrmDealContact, CrmDealPartner, CrmDealStage, CrmExchangeRate } from '@/app/types/crmTypes';
import { STAGE_PROBABILITY } from '@/app/types/crmTypes';
import { procedure } from '../procedure';
import type { RpcContext } from '../procedure';
import { badRequest, notFound } from '../errors';
import { serialize, dateOnly } from '@/server/db/serialize';
import { assertBoardAccess, assertOwner } from '@/server/auth/access';
import { isValidNip, normalizeNip } from '@/lib/nip';

const COMPANY_FIELDS = ['name', 'domain', 'address', 'phone', 'email', 'industry', 'notes', 'nip', 'billing_address', 'billing_country'] as const;
const CONTACT_FIELDS = ['company_id', 'first_name', 'last_name', 'email', 'phone', 'position', 'notes'] as const;
const DEAL_FIELDS = ['title', 'company_id', 'contact_id', 'stage', 'value', 'value_max', 'currency', 'probability', 'expected_close_date', 'notes', 'source', 'next_step', 'next_step_at'] as const;
const ACTIVITY_FIELDS = ['company_id', 'contact_id', 'deal_id', 'type', 'subject', 'body', 'date'] as const;
const DEAL_CONTACT_SELECT = { id: true, deal_id: true, contact_id: true, crm_contacts: { select: { id: true, first_name: true, last_name: true, email: true, phone: true, position: true } } } as const;

/** Stages after which a deal needs no next step. */
const CLOSED_STAGES: readonly CrmDealStage[] = ['won', 'lost'];

/** Step given to a new deal that was saved without one. */
const DEFAULT_NEXT_STEP = 'Oddzwonić';

/** History entry subject per contact outcome. */
const OUTCOME_SUBJECT: Record<ContactOutcome, string> = { talked: 'Rozmawialiśmy', no_answer: 'Nie odbiera', not_for_us: 'Nie dla nas' };

/**
 * Parses a date with time from the client.
 *
 * @param value - ISO string.
 * @returns The moment.
 * @throws 400 when the value is not a date.
 */
function parseMoment(value: unknown): Date {
     const at = new Date(value as string);
     if (Number.isNaN(at.getTime())) throw badRequest('Nieprawidłowa data następnego kroku');
     return at;
}

/**
 * Copies known fields from a client payload.
 *
 * @param payload - Client data.
 * @param fields - Allowed column names.
 * @returns Data for Prisma.
 */
function pick(payload: Record<string, unknown>, fields: readonly string[]): Record<string, any> {
     const out: Record<string, any> = {};
     for (const f of fields) if (payload[f] !== undefined) out[f] = payload[f];
     if ('expected_close_date' in out) out.expected_close_date = dateOnly(out.expected_close_date);
     if (out.next_step_at) out.next_step_at = parseMoment(out.next_step_at);
     if ('date' in out && out.date) out.date = new Date(out.date);
     return out;
}

/**
 * Validates the invoicing fields of a company payload in place: NIP with its
 * checksum (stored as ten digits), billing country as an ISO code.
 *
 * @param data - Picked company fields.
 * @returns The same object.
 * @throws 400 when the NIP or country is invalid.
 */
function checkCompanyBilling(data: Record<string, any>): Record<string, any> {
     if (typeof data.nip === 'string') {
          const nip = data.nip.trim() ? normalizeNip(data.nip) : null;
          if (nip && !isValidNip(nip)) throw badRequest('NIP: nieprawidłowa suma kontrolna');
          data.nip = nip;
     }
     if (data.billing_country !== undefined) {
          const country = typeof data.billing_country === 'string' ? data.billing_country.trim().toUpperCase() : '';
          if (!/^[A-Z]{2}$/.test(country)) throw badRequest('Kraj: kod ISO, np. PL');
          data.billing_country = country;
     }
     return data;
}

/**
 * Wraps a CRM procedure with the owner-only check.
 *
 * @param run - Procedure body.
 * @returns Procedure.
 */
function crm<A, R>(run: (ctx: RpcContext, args: A) => Promise<R>) {
     return procedure<A, R>(async (ctx, args) => {
          assertOwner(ctx.user);
          return run(ctx, args);
     });
}

/**
 * Deal contact row to the UI shape.
 *
 * @param r - crm_deal_contacts row with the contact.
 * @returns CrmDealContact.
 */
function toDealContact(r: { id: string; deal_id: string; contact_id: string; crm_contacts: object }): CrmDealContact {
     return { id: r.id, deal_id: r.deal_id, contact_id: r.contact_id, contact: r.crm_contacts } as unknown as CrmDealContact;
}

export const crmProcedures = {
     getCrmCompanies: crm<void, CrmCompany[]>(async ({ db }) => {
          const rows = await db.crm_companies.findMany({ orderBy: { name: 'asc' }, include: { _count: { select: { crm_contacts: true, crm_deals: true } } } });
          return rows.map(({ _count, ...c }) => ({ ...serialize<CrmCompany>('crm_companies', c), contact_count: _count.crm_contacts, deal_count: _count.crm_deals }));
     }),

     getCrmCompanyById: crm<string, CrmCompany>(async ({ db }, id) => {
          const row = await db.crm_companies.findUnique({ where: { id }, include: { _count: { select: { crm_contacts: true, crm_deals: true } } } });
          if (!row) throw notFound('Company not found');
          const { _count, ...c } = row;
          return { ...serialize<CrmCompany>('crm_companies', c), contact_count: _count.crm_contacts, deal_count: _count.crm_deals };
     }),

     createCrmCompany: crm<Partial<CrmCompany>, CrmCompany>(async ({ db, user }, payload) => {
          const row = await db.crm_companies.create({ data: { ...(checkCompanyBilling(pick(payload, COMPANY_FIELDS)) as { name: string }), created_by: user.id } });
          return serialize<CrmCompany>('crm_companies', row);
     }),

     updateCrmCompany: crm<{ id: string; data: Partial<CrmCompany> }, CrmCompany>(async ({ db }, { id, data }) => {
          const row = await db.crm_companies.update({ where: { id }, data: { ...checkCompanyBilling(pick(data, COMPANY_FIELDS)), updated_at: new Date() } });
          return serialize<CrmCompany>('crm_companies', row);
     }),

     deleteCrmCompany: crm<string, { id: string }>(async ({ db }, id) => {
          await db.crm_companies.deleteMany({ where: { id } });
          return { id };
     }),

     getCrmContactsByCompany: crm<string, CrmContact[]>(async ({ db }, companyId) => {
          return serialize<CrmContact[]>('crm_contacts', await db.crm_contacts.findMany({ where: { company_id: companyId }, orderBy: { last_name: 'asc' } }));
     }),

     createCrmContact: crm<Partial<CrmContact>, CrmContact>(async ({ db }, payload) => {
          const row = await db.crm_contacts.create({ data: pick(payload, CONTACT_FIELDS) as { company_id: string; first_name: string; last_name: string } });
          return serialize<CrmContact>('crm_contacts', row);
     }),

     updateCrmContact: crm<{ id: string; data: Partial<CrmContact> }, CrmContact>(async ({ db }, { id, data }) => {
          const row = await db.crm_contacts.update({ where: { id }, data: { ...pick(data, CONTACT_FIELDS), updated_at: new Date() } });
          return serialize<CrmContact>('crm_contacts', row);
     }),

     deleteCrmContact: crm<{ id: string; companyId: string }, { id: string }>(async ({ db }, { id }) => {
          await db.crm_contacts.deleteMany({ where: { id } });
          return { id };
     }),

     /** Deals, newest first, with company, main contact, all contacts and linked board. */
     getCrmDeals: crm<{ stage?: CrmDealStage } | void, CrmDeal[]>(async ({ db }, args) => {
          const rows = await db.crm_deals.findMany({
               where: args && args.stage ? { stage: args.stage } : {},
               orderBy: { created_at: 'desc' },
               include: {
                    crm_companies: { select: { id: true, name: true, phone: true, email: true, address: true } },
                    crm_contacts: { select: { id: true, first_name: true, last_name: true, email: true, phone: true } },
                    crm_deal_boards: { select: { board_id: true } },
                    crm_deal_contacts: { select: DEAL_CONTACT_SELECT },
               },
          });
          return rows.map(({ crm_companies, crm_contacts, crm_deal_boards, crm_deal_contacts, ...d }) => ({
               ...serialize<CrmDeal>('crm_deals', d),
               company: crm_companies as CrmDeal['company'],
               contact: crm_contacts as CrmDeal['contact'],
               contacts: crm_deal_contacts.map(toDealContact),
               board_id: crm_deal_boards?.board_id ?? null,
          }));
     }),

     getCrmDealById: crm<string, CrmDeal>(async ({ db }, id) => {
          const row = await db.crm_deals.findUnique({
               where: { id },
               include: {
                    crm_companies: { select: { id: true, name: true, domain: true, email: true, phone: true, address: true } },
                    crm_contacts: { select: { id: true, first_name: true, last_name: true, email: true, phone: true, position: true } },
                    crm_deal_boards: { select: { board_id: true } },
                    crm_deal_contacts: { select: DEAL_CONTACT_SELECT },
               },
          });
          if (!row) throw notFound('Deal not found');
          const { crm_companies, crm_contacts, crm_deal_boards, crm_deal_contacts, ...d } = row;
          return {
               ...serialize<CrmDeal>('crm_deals', d),
               company: crm_companies as CrmDeal['company'],
               contact: crm_contacts as CrmDeal['contact'],
               contacts: crm_deal_contacts.map(toDealContact),
               board_id: crm_deal_boards?.board_id ?? null,
          };
     }),

     /** Creates a deal; probability follows the stage. */
     createCrmDeal: crm<Partial<CrmDeal>, CrmDeal>(async ({ db, user }, payload) => {
          const data = pick(payload, DEAL_FIELDS);
          if (data.stage) data.probability = STAGE_PROBABILITY[data.stage as CrmDealStage] ?? data.probability;
          if (!CLOSED_STAGES.includes((data.stage ?? 'lead') as CrmDealStage) && !data.next_step_at) {
               data.next_step = data.next_step || DEFAULT_NEXT_STEP;
               data.next_step_at = new Date();
          }
          const row = await db.crm_deals.create({ data: { ...(data as { title: string; company_id: string }), created_by: user.id } });
          return serialize<CrmDeal>('crm_deals', row);
     }),

     updateCrmDeal: crm<{ id: string; data: Partial<CrmDeal> }, CrmDeal>(async ({ db }, { id, data }) => {
          const fields = pick(data, DEAL_FIELDS);
          if (fields.stage) fields.probability = STAGE_PROBABILITY[fields.stage as CrmDealStage];
          if (CLOSED_STAGES.includes(fields.stage as CrmDealStage)) Object.assign(fields, { next_step: null, next_step_at: null });
          const row = await db.crm_deals.update({ where: { id }, data: { ...fields, updated_at: new Date() } });
          return serialize<CrmDeal>('crm_deals', row);
     }),

     /**
      * Records how a contact attempt ended: writes a history entry, sets the first contact time once
      * and either plans the next step or closes the deal as lost.
      */
     logCrmContact: crm<{ dealId: string; outcome: ContactOutcome; nextStep?: string | null; nextStepAt?: string | null; note?: string | null }, ContactOutcomeResult>(
          async ({ db, user }, { dealId, outcome, nextStep, nextStepAt, note }) => {
               if (!(outcome in OUTCOME_SUBJECT)) throw badRequest('Nieznany wynik kontaktu');
               const closes = outcome === 'not_for_us';
               if (!closes && !nextStepAt) throw badRequest('Podaj termin następnego kroku');
               const nextAt = closes ? null : parseMoment(nextStepAt);
               return db.$transaction(async (tx) => {
                    const before = await tx.crm_deals.findUnique({ where: { id: dealId } });
                    if (!before) throw notFound('Deal not found');
                    const now = new Date();
                    // A conversation moves a new lead on; a missed call leaves the stage as it was
                    const stage: CrmDealStage = closes ? 'lost' : outcome === 'talked' && before.stage === 'lead' ? 'qualification' : (before.stage as CrmDealStage);
                    const row = await tx.crm_deals.update({
                         where: { id: dealId },
                         data: {
                              stage,
                              ...(stage !== before.stage ? { probability: STAGE_PROBABILITY[stage] } : {}),
                              next_step: closes ? null : nextStep?.trim().slice(0, 300) || (outcome === 'no_answer' ? 'Zadzwonić ponownie' : 'Wrócić do klienta'),
                              next_step_at: nextAt,
                              first_contact_at: before.first_contact_at ?? now,
                              updated_at: now,
                         },
                    });
                    const activity = await tx.crm_activities.create({
                         data: { company_id: before.company_id, contact_id: before.contact_id, deal_id: dealId, type: 'call', subject: OUTCOME_SUBJECT[outcome], body: note?.trim() || null, created_by: user.id },
                         select: { id: true },
                    });
                    return {
                         deal: serialize<CrmDeal>('crm_deals', row),
                         activityId: activity.id,
                         previous: {
                              stage: before.stage as CrmDealStage,
                              probability: before.probability,
                              next_step: before.next_step,
                              next_step_at: before.next_step_at?.toISOString() ?? null,
                              first_contact_at: before.first_contact_at?.toISOString() ?? null,
                         },
                    };
               });
          },
     ),

     /** Takes back a contact outcome: restores the deal and removes the history entry. */
     undoCrmContact: crm<{ dealId: string; activityId: string; previous: ContactOutcomePrevious }, CrmDeal>(async ({ db }, { dealId, activityId, previous }) => {
          if (!(previous.stage in STAGE_PROBABILITY)) throw badRequest('Nieznany etap');
          const [row] = await db.$transaction([
               db.crm_deals.update({
                    where: { id: dealId },
                    data: {
                         stage: previous.stage,
                         probability: previous.probability,
                         next_step: previous.next_step,
                         next_step_at: previous.next_step_at ? parseMoment(previous.next_step_at) : null,
                         first_contact_at: previous.first_contact_at ? parseMoment(previous.first_contact_at) : null,
                         updated_at: new Date(),
                    },
               }),
               db.crm_activities.deleteMany({ where: { id: activityId, deal_id: dealId } }),
          ]);
          return serialize<CrmDeal>('crm_deals', row);
     }),

     deleteCrmDeal: crm<string, { id: string }>(async ({ db }, id) => {
          await db.crm_deals.deleteMany({ where: { id } });
          return { id };
     }),

     getCrmDealPartners: crm<string, CrmDealPartner[]>(async ({ db }, dealId) => {
          const rows = await db.crm_deal_partners.findMany({
               where: { deal_id: dealId },
               include: { crm_companies: { select: { id: true, name: true } }, crm_contacts: { select: { id: true, first_name: true, last_name: true, email: true } } },
          });
          return rows.map(({ crm_companies, crm_contacts, ...p }) => ({ ...p, company: crm_companies, contact: crm_contacts }) as unknown as CrmDealPartner);
     }),

     addCrmDealPartner: crm<{ deal_id: string; company_id: string; contact_id?: string }, CrmDealPartner>(async ({ db }, p) => {
          return (await db.crm_deal_partners.create({ data: { deal_id: p.deal_id, company_id: p.company_id, contact_id: p.contact_id ?? null } })) as unknown as CrmDealPartner;
     }),

     removeCrmDealPartner: crm<{ id: string; dealId: string }, { id: string }>(async ({ db }, { id }) => {
          await db.crm_deal_partners.deleteMany({ where: { id } });
          return { id };
     }),

     /** Activities of a company and/or deal, newest first, with author. */
     getCrmActivities: crm<{ companyId?: string; dealId?: string }, CrmActivity[]>(async ({ db }, { companyId, dealId }) => {
          const rows = await db.crm_activities.findMany({
               where: { ...(companyId ? { company_id: companyId } : {}), ...(dealId ? { deal_id: dealId } : {}) },
               orderBy: { date: 'desc' },
               include: { users: { select: { id: true, name: true, image: true, custom_image: true } } },
          });
          return rows.map(({ users, ...a }) => ({ ...serialize<CrmActivity>('crm_activities', a), creator: users as CrmActivity['creator'] }));
     }),

     createCrmActivity: crm<Partial<CrmActivity>, CrmActivity>(async ({ db, user }, payload) => {
          const row = await db.crm_activities.create({ data: { ...(pick(payload, ACTIVITY_FIELDS) as { company_id: string; type: string }), created_by: user.id } });
          return serialize<CrmActivity>('crm_activities', row);
     }),

     deleteCrmActivity: crm<{ id: string; companyId: string; dealId?: string }, { id: string }>(async ({ db }, { id }) => {
          await db.crm_activities.deleteMany({ where: { id } });
          return { id };
     }),

     /** Links a deal to one board (replacing any previous link). */
     linkCrmDealToBoard: crm<{ deal_id: string; board_id: string }, { deal_id: string; board_id: string }>(async ({ db, user }, { deal_id, board_id }) => {
          await assertBoardAccess(db, user, board_id);
          await db.crm_deal_boards.upsert({ where: { deal_id }, create: { deal_id, board_id }, update: { board_id } });
          return { deal_id, board_id };
     }),

     /** Replaces the deal's contacts. */
     setCrmDealContacts: crm<{ dealId: string; contactIds: string[] }, CrmDealContact[]>(async ({ db }, { dealId, contactIds }) => {
          await db.$transaction([
               db.crm_deal_contacts.deleteMany({ where: { deal_id: dealId } }),
               db.crm_deal_contacts.createMany({ data: [...new Set(contactIds)].map((contact_id) => ({ deal_id: dealId, contact_id })) }),
          ]);
          const rows = await db.crm_deal_contacts.findMany({ where: { deal_id: dealId }, select: DEAL_CONTACT_SELECT });
          return rows.map(toDealContact);
     }),

     getCrmExchangeRates: crm<void, CrmExchangeRate[]>(async ({ db }) => serialize<CrmExchangeRate[]>('crm_exchange_rates', await db.crm_exchange_rates.findMany())),

     getCrmDealSources: crm<void, { id: string; name: string }[]>(async ({ db }) => db.crm_deal_sources.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } })),

     addCrmDealSource: crm<string, { id: string; name: string }>(async ({ db }, name) => db.crm_deal_sources.upsert({ where: { name }, create: { name }, update: {}, select: { id: true, name: true } })),
};
