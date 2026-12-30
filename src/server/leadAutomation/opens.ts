/**
 * Openings of automatic e-mails.
 *
 * @module server/leadAutomation/opens
 */

import type { Db } from '@/server/db/client';

/** Mail clients load the picture several times while showing one mail. */
const SAME_OPEN_MS = 60_000;

/**
 * Records an opening. An opened mail has certainly been delivered, whatever the provider said so far.
 *
 * @param db - Prisma client.
 * @param id - Message.
 * @param now - Current time.
 */
export async function recordOpen(db: Db, id: string, now = new Date()): Promise<void> {
     const arrived = { id, channel: 'mail', sent_at: { not: null } };
     await db.lead_messages.updateMany({ where: { ...arrived, opened_at: null }, data: { opened_at: now } });
     await db.lead_messages.updateMany({
          where: { ...arrived, OR: [{ last_opened_at: null }, { last_opened_at: { lt: new Date(now.getTime() - SAME_OPEN_MS) } }] },
          data: { last_opened_at: now, open_count: { increment: 1 } },
     });
     await db.lead_messages.updateMany({ where: { ...arrived, status: { in: ['sent', 'failed'] } }, data: { status: 'delivered', reason: null } });
     await db.lead_messages.updateMany({ where: { ...arrived, delivered_at: null }, data: { delivered_at: now } });
}
