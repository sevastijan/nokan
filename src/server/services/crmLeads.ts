/**
 * Lead intake for the CRM (POST /api/crm/leads, authenticated by an API key):
 * creates the company, contact and a deal in the "lead" stage, then notifies
 * the workspace owners in the app and the lead's recipients by e-mail.
 *
 * @module server/services/crmLeads
 */

import { createHash } from 'node:crypto';
import type { Db } from '@/server/db/client';
import { badRequest } from '@/server/rpc/errors';
import { sendPushSafely, type PushPayload } from './push';
import { leadMailRecipients } from './leadRecipients';
import { dealPath, endOfDay } from '@/lib/leads';

/** Public address used in links sent outside the app. */
const APP_URL = 'https://nokan.nkdlab.space';

/** Lead as sent by an outside form. */
export interface LeadPayload {
     first_name: string;
     last_name: string;
     email?: string;
     phone?: string;
     position?: string;
     company_name?: string;
     company_domain?: string;
     company_industry?: string;
     title: string;
     value?: number;
     value_max?: number;
     currency?: string;
     source?: string;
     notes?: string;
}

/** Sends the e-mail about a new lead to one address. */
export type LeadMailer = (to: string, lead: LeadPayload, contactName: string, dealId: string) => Promise<void>;

/** Sends the push message about a new lead to one owner; must not throw. */
export type LeadPusher = (db: Db, payload: PushPayload) => Promise<void>;

/**
 * @param apiKey - Raw key from the x-api-key header
 * @returns SHA-256 hex digest stored in crm_api_keys.key_hash
 */
export function hashCrmKey(apiKey: string): string {
     return createHash('sha256').update(apiKey).digest('hex');
}

/**
 * @param db - Prisma client
 * @param apiKey - Raw key, or null
 * @returns Whether the key exists and is active
 */
export async function isValidCrmKey(db: Db, apiKey: string | null): Promise<boolean> {
     if (!apiKey) return false;
     const row = await db.crm_api_keys.findFirst({ where: { key_hash: hashCrmKey(apiKey), active: true }, select: { id: true } });
     return !!row;
}

/**
 * Default mailer: Resend with the lead template.
 *
 * @param to - Recipient's e-mail
 * @param lead - Lead
 * @param contactName - Contact's full name
 * @param dealId - Deal the e-mail links to
 */
export const resendLeadMailer: LeadMailer = async (to, lead, contactName, dealId) => {
     const [{ Resend }, { newCrmLeadTemplate }] = await Promise.all([import('resend'), import('@/app/lib/email/templates')]);
     const html = newCrmLeadTemplate(
          lead.title,
          contactName,
          `${APP_URL}${dealPath(dealId)}`,
          lead.company_name,
          lead.email,
          lead.phone,
          lead.source,
          lead.value,
          lead.value_max,
          lead.currency,
          lead.notes,
     );
     await new Resend(process.env.RESEND_API_KEY).emails.send({ from: process.env.EMAIL_FROM || 'noreply@example.com', to, subject: `Nowy lead CRM: ${lead.title}`, html });
};

/**
 * @param value - Raw value
 * @param max - Maximum length
 * @returns Trimmed string or null
 */
function text(value: unknown, max = 500): string | null {
     return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null;
}

/**
 * @param value - Raw value
 * @returns Non-negative finite number, or 0
 */
function amount(value: unknown): number {
     const n = typeof value === 'number' ? value : Number(value);
     return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Leads to call back today: open deals whose next step is due by the end of the day.
 * The same rule as the "Oddzwoń" group of the "Dziś" queue, so the icon badge and the list agree.
 *
 * @param db - Prisma client
 * @param now - Current time
 * @returns Number of leads
 */
export async function countLeadsToCall(db: Db, now = new Date()): Promise<number> {
     return db.crm_deals.count({ where: { stage: { notIn: ['won', 'lost'] }, next_step_at: { lte: endOfDay(now) } } });
}

/**
 * Creates company (optional), contact and deal in one transaction, then notifies owners.
 *
 * @param db - Prisma client
 * @param body - Lead payload
 * @param mailer - E-mail sender (best effort)
 * @param pusher - Push sender (best effort)
 * @returns Ids of the created records
 */
export async function createLead(db: Db, body: Partial<LeadPayload>, mailer: LeadMailer = resendLeadMailer, pusher: LeadPusher = sendPushSafely) {
     const title = text(body.title, 255);
     const firstName = text(body.first_name, 100);
     const lastName = text(body.last_name, 100);
     if (!title || !firstName || !lastName) throw badRequest('Missing required fields: title, first_name, last_name');
     const companyName = text(body.company_name, 255);

     const ids = await db.$transaction(async (tx) => {
          // Contacts and deals require a company; a private person gets one named after them
          const company = await tx.crm_companies.create({
               data: { name: companyName ?? `${firstName} ${lastName}`, domain: text(body.company_domain, 255), industry: text(body.company_industry, 255) ?? undefined },
               select: { id: true },
          });
          const contact = await tx.crm_contacts.create({
               data: { first_name: firstName, last_name: lastName, email: text(body.email, 255), phone: text(body.phone, 50), position: text(body.position, 255), company_id: company.id },
               select: { id: true },
          });
          const deal = await tx.crm_deals.create({
               data: {
                    title,
                    company_id: company.id,
                    contact_id: contact.id,
                    stage: 'lead',
                    value: amount(body.value),
                    value_max: amount(body.value_max),
                    currency: text(body.currency, 3)?.toUpperCase() ?? 'PLN',
                    probability: 10,
                    source: text(body.source, 255),
                    notes: text(body.notes, 5000),
                    next_step: 'Oddzwonić',
                    next_step_at: new Date(),
               },
               select: { id: true },
          });
          await tx.crm_deal_contacts.create({ data: { deal_id: deal.id, contact_id: contact.id } });
          return { deal_id: deal.id, company_id: company.id, contact_id: contact.id };
     });

     const contactName = `${firstName} ${lastName}`;
     const lead = { ...body, title, first_name: firstName, last_name: lastName } as LeadPayload;
     try {
          const owners = await db.users.findMany({ where: { role: 'OWNER' }, select: { id: true } });
          await db.notifications.createMany({
               data: owners.map((o) => ({ user_id: o.id, type: 'new_submission', message: `Nowy lead: ${title} od ${contactName} (${companyName || 'brak firmy'})`, link: dealPath(ids.deal_id), read: false })),
          });
          const waiting = await countLeadsToCall(db);
          // Not awaited: the form that sent the lead should not wait for push services
          for (const o of owners) {
               void pusher(db, { userId: o.id, title: `Nowy lead: ${contactName}`, body: title, url: dealPath(ids.deal_id), tag: `lead-${ids.deal_id}`, type: 'notification', badge: waiting });
          }
          const recipients = await leadMailRecipients(db, lead.source);
          await Promise.all(recipients.map((to) => mailer(to, lead, contactName, ids.deal_id).catch((err) => console.error('[crm/leads] e-mail failed:', err))));
     } catch (err) {
          // Notifications are best-effort; the lead is already saved
          console.error('[crm/leads] notify failed:', err);
     }
     return { success: true, ...ids };
}

/** Fetches the NBP mid rate of a currency in PLN. */
export type RateFetcher = (currency: string) => Promise<number>;

/**
 * @param currency - ISO code
 * @returns NBP table A mid rate
 */
export const nbpRate: RateFetcher = async (currency) => {
     const res = await fetch(`https://api.nbp.pl/api/exchangerates/rates/a/${currency}/?format=json`, { cache: 'no-store' });
     if (!res.ok) throw new Error(`NBP API error for ${currency}: ${res.status}`);
     const data = (await res.json()) as { rates: Array<{ mid: number }> };
     return data.rates[0].mid;
};

/** Currencies shown on the CRM dashboard. */
const RATE_CURRENCIES = ['EUR', 'USD'] as const;
const RATE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * EUR and USD rates in PLN, cached in crm_exchange_rates for 24 hours.
 *
 * @param db - Prisma client
 * @param fetchRate - Rate source
 * @param now - Current time
 * @returns Rates
 */
export async function exchangeRates(db: Db, fetchRate: RateFetcher = nbpRate, now = new Date()) {
     const cached = await db.crm_exchange_rates.findMany({ where: { currency: { in: [...RATE_CURRENCIES] } } });
     const results: Array<{ currency: string; rate_to_pln: number; fetched_at: string }> = [];
     for (const currency of RATE_CURRENCIES) {
          const row = cached.find((c) => c.currency === currency);
          if (row?.fetched_at && now.getTime() - row.fetched_at.getTime() < RATE_MAX_AGE_MS) {
               results.push({ currency, rate_to_pln: Number(row.rate_to_pln), fetched_at: row.fetched_at.toISOString() });
               continue;
          }
          const rate = await fetchRate(currency);
          await db.crm_exchange_rates
               .upsert({ where: { currency }, update: { rate_to_pln: rate, fetched_at: now }, create: { currency, rate_to_pln: rate, fetched_at: now } })
               .catch((err) => console.error(`[crm/exchange-rates] cache write failed for ${currency}:`, err));
          results.push({ currency, rate_to_pln: rate, fetched_at: now.toISOString() });
     }
     return results;
}
