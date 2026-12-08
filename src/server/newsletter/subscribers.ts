/**
 * Adding subscribers in bulk. Existing addresses are never touched, so an
 * import cannot bring back someone who unsubscribed; addresses on the space's
 * suppression list are skipped too.
 *
 * @module server/newsletter/subscribers
 */

import type { Db } from '@/server/db/client';
import type { NewsletterImportResult, NewsletterImportRow, NewsletterSource, NewsletterSubscriberStatus } from '@/app/types/newsletterTypes';
import { suppressedAmong } from '@/server/outreach/suppression';
import { isEmail } from './lists';

/** Largest import in one call. */
export const MAX_IMPORT = 5000;

/** Rows per INSERT statement. */
const CHUNK = 1000;

/** Options of {@link addSubscribers}. */
export interface AddSubscribersOptions {
     listId: string;
     workspaceId: string;
     rows: NewsletterImportRow[];
     status: Extract<NewsletterSubscriberStatus, 'pending' | 'subscribed'>;
     source: NewsletterSource;
     consentText: string | null;
     userId: string | null;
     now?: Date;
}

/**
 * Adds new addresses to a list.
 *
 * @param db - Prisma client.
 * @param opts - List, rows and the consent record.
 * @returns Counts of added, existing, suppressed and invalid rows.
 */
export async function addSubscribers(db: Db, opts: AddSubscribersOptions): Promise<NewsletterImportResult> {
     const now = opts.now ?? new Date();
     const invalid: string[] = [];
     const byEmail = new Map<string, NewsletterImportRow>();
     for (const row of opts.rows) {
          const email = String(row?.email ?? '').trim().toLowerCase();
          if (!isEmail(email)) {
               if (email) invalid.push(email.slice(0, 100));
               continue;
          }
          const name = typeof row.name === 'string' ? row.name.trim().slice(0, 120) : '';
          if (!byEmail.has(email)) byEmail.set(email, { email, name: name || undefined });
     }
     const emails = [...byEmail.keys()];
     const suppressed = await suppressedAmong(db, opts.workspaceId, emails);
     const existing = new Set(
          (await db.newsletter_subscribers.findMany({ where: { list_id: opts.listId, email: { in: emails } }, select: { email: true } })).map((r) => r.email),
     );
     const fresh = emails.filter((e) => !suppressed.has(e) && !existing.has(e));
     let added = 0;
     for (let i = 0; i < fresh.length; i += CHUNK) {
          const res = await db.newsletter_subscribers.createMany({
               data: fresh.slice(i, i + CHUNK).map((email) => ({
                    list_id: opts.listId,
                    email,
                    name: byEmail.get(email)!.name ?? null,
                    status: opts.status,
                    source: opts.source,
                    consent_text: opts.consentText,
                    consent_at: opts.consentText ? now : null,
                    confirmed_at: opts.status === 'subscribed' ? now : null,
                    created_by: opts.userId,
                    created_at: now,
                    updated_at: now,
               })),
               skipDuplicates: true,
          });
          added += res.count;
     }
     return { added, existing: existing.size + (fresh.length - added), suppressed: [...suppressed].filter((e) => !existing.has(e)).length, invalid };
}
