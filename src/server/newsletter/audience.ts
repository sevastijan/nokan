/**
 * Who an issue goes to: the subscribers of its list, the contacts who agreed
 * in a campaign of the space, or both. A contact with a consent gets the
 * issue as a subscriber of the list (source "campaign_consent", with the date
 * of the consent), so the unsubscribe link and the numbers work as for anyone
 * else. Rows that already exist are never touched: whoever left the list, or
 * bounced, is not brought back. A row added this way gets mail only while the
 * consent stands. The suppression list always wins.
 *
 * @module server/newsletter/audience
 */

import type { NewsletterAudience } from '@/app/types/newsletterTypes';
import type { DbOrTx } from '@/server/db/client';
import { normaliseEmail, suppressedAmong } from '@/server/outreach/suppression';
import { isEmail } from './lists';

/** Audiences an issue can have. */
export const AUDIENCES: readonly NewsletterAudience[] = ['list', 'consents', 'both'];

/** Source of a subscriber who joined the list through a campaign consent. */
export const CONSENT_SOURCE = 'campaign_consent';

/** Rows per INSERT statement. */
const CHUNK = 1000;

/** A contact of the space who agreed to commercial e-mail. */
export interface ConsentContact {
     /** Lower-case address. */
     email: string;
     name: string | null;
     consentAt: Date | null;
     consentSource: string | null;
}

/**
 * @param value - Stored or sent audience.
 * @returns The audience, or null for anything else.
 */
export function readAudience(value: unknown): NewsletterAudience | null {
     return AUDIENCES.find((a) => a === value) ?? null;
}

/**
 * Contacts with a stored consent who are (or were) recipients of a campaign of
 * the space. One row per address; the earliest consent is kept.
 *
 * @param db - Prisma client or an open transaction.
 * @param workspaceId - Space.
 * @returns Contacts with a usable address.
 */
export async function consentContacts(db: DbOrTx, workspaceId: string): Promise<ConsentContact[]> {
     const rows = await db.crm_contacts.findMany({
          where: { consent_status: 'granted', email: { not: null }, outreach_enrollments: { some: { outreach_sequences: { workspace_id: workspaceId } } } },
          select: { first_name: true, last_name: true, email: true, consent_at: true, consent_source: true },
          orderBy: [{ consent_at: 'asc' }, { id: 'asc' }],
     });
     const byEmail = new Map<string, ConsentContact>();
     for (const row of rows) {
          const { email } = normaliseEmail(row.email ?? '');
          if (!isEmail(email) || byEmail.has(email)) continue;
          byEmail.set(email, { email, name: `${row.first_name} ${row.last_name}`.trim().slice(0, 120) || null, consentAt: row.consent_at, consentSource: row.consent_source });
     }
     return [...byEmail.values()];
}

/** Addresses an issue would go to, per audience. */
export type AudienceEmails = Record<NewsletterAudience, string[]>;

/**
 * Works out who each audience holds right now, without changing anything.
 *
 * @param db - Prisma client or an open transaction.
 * @param list - List of the issue and its space.
 * @returns Addresses per audience, without suppressed ones, without contacts
 * whose row on the list says they may not get mail, and without rows that
 * came from a consent that no longer stands.
 */
export async function audienceEmails(db: DbOrTx, list: { id: string; workspace_id: string }): Promise<AudienceEmails> {
     const [subscribers, contacts] = await Promise.all([
          db.newsletter_subscribers.findMany({ where: { list_id: list.id }, select: { email: true, status: true, source: true } }),
          consentContacts(db, list.workspace_id),
     ]);
     const statusOf = new Map(subscribers.map((s) => [s.email, s.status]));
     const consenting = new Set(contacts.map((c) => c.email));
     const blocked = await suppressedAmong(db, list.workspace_id, [...statusOf.keys(), ...consenting]);
     // A row that came from a campaign consent is only as good as that consent: once the consent is gone
     // (set back to "none" or "asked", or the contact left the campaigns of the space) the address gets
     // nothing, whatever the audience, and gets mail again if the consent returns
     const onList = subscribers.filter((s) => s.status === 'subscribed' && !blocked.has(s.email) && (s.source !== CONSENT_SOURCE || consenting.has(s.email))).map((s) => s.email);
     // A contact with a row on the list follows that row: only "subscribed" gets mail
     const agreed = contacts.filter((c) => !blocked.has(c.email) && (statusOf.get(c.email) ?? 'subscribed') === 'subscribed').map((c) => c.email);
     return { list: onList, consents: agreed, both: [...new Set([...onList, ...agreed])] };
}

/**
 * Adds contacts with a consent to the list as subscribers. Addresses already
 * on the list (whatever their status) and suppressed ones are left out.
 *
 * @param db - Prisma client or an open transaction.
 * @param list - List and its space.
 * @param now - Clock.
 * @returns Number of new subscribers.
 */
export async function addConsentContacts(db: DbOrTx, list: { id: string; workspace_id: string }, now: Date): Promise<number> {
     const contacts = await consentContacts(db, list.workspace_id);
     if (!contacts.length) return 0;
     const emails = contacts.map((c) => c.email);
     const blocked = await suppressedAmong(db, list.workspace_id, emails);
     const existing = new Set((await db.newsletter_subscribers.findMany({ where: { list_id: list.id, email: { in: emails } }, select: { email: true } })).map((s) => s.email));
     const fresh = contacts.filter((c) => !blocked.has(c.email) && !existing.has(c.email));
     let added = 0;
     for (let i = 0; i < fresh.length; i += CHUNK) {
          const res = await db.newsletter_subscribers.createMany({
               data: fresh.slice(i, i + CHUNK).map((c) => ({
                    list_id: list.id,
                    email: c.email,
                    name: c.name,
                    status: 'subscribed',
                    source: CONSENT_SOURCE,
                    consent_text: `Zgoda z kampanii${c.consentSource ? `: ${c.consentSource}` : ''}`.slice(0, 500),
                    consent_at: c.consentAt ?? now,
                    confirmed_at: now,
                    created_at: now,
                    updated_at: now,
               })),
               skipDuplicates: true,
          });
          added += res.count;
     }
     return added;
}
