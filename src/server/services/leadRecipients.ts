/**
 * Who gets the e-mails about CRM leads.
 *
 * A lead of a product with its own inbox goes to that inbox only. Every other
 * lead goes to the workspace owners who keep "Nowe leady" switched on in their profile.
 *
 * @module server/services/leadRecipients
 */

import type { Db } from '@/server/db/client';

/** Shared inboxes of products, matched by a phrase in the lead's source (case-insensitive). */
const PRODUCT_INBOXES: ReadonlyArray<{ phrase: string; email: string }> = [{ phrase: 'frostbase', email: 'kontakt@frostbase.pl' }];

/**
 * @param db - Prisma client
 * @param source - Source of the lead, e.g. "frostbase.pl/spotkanie"
 * @returns Addresses to write to; empty when every owner switched these e-mails off
 */
export async function leadMailRecipients(db: Db, source?: string | null): Promise<string[]> {
     const normalized = source?.toLowerCase() ?? '';
     const inbox = PRODUCT_INBOXES.find(({ phrase }) => normalized.includes(phrase));
     if (inbox) return [inbox.email];

     const owners = await db.users.findMany({
          where: { role: 'OWNER' },
          select: { email: true, notification_preferences: { select: { email_new_lead: true } } },
     });
     return owners.filter((o) => o.notification_preferences?.email_new_lead !== false).map((o) => o.email);
}
