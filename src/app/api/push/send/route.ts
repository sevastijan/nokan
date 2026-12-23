import { NextRequest } from 'next/server';
import { withUser } from '@/server/http/route';
import { isOwner } from '@/server/auth/current-user';
import { badRequest, forbidden } from '@/server/rpc/errors';
import { sendPush, type PushPayload } from '@/server/services/push';

export const dynamic = 'force-dynamic';

/**
 * POST: sends a push notification with a free title, text and link to a
 * user's devices. Workspace owners only: the app itself pushes from the
 * server (chat messages, notifications), so nobody else needs to choose what
 * lands on another person's lock screen.
 *
 * @param req - Body: {@link PushPayload}
 * @returns `{ success, sent }` or `{ success, skipped, reason }`
 */
export async function POST(req: NextRequest) {
     return withUser('push/send', async ({ db, user }) => {
          if (!isOwner(user)) throw forbidden();
          const payload = (await req.json().catch(() => ({}))) as Partial<PushPayload>;
          if (!payload.userId || !payload.title) throw badRequest('Missing userId or title');
          const result = await sendPush(db, payload as PushPayload);
          if ('skipped' in result) return { success: true, skipped: true, reason: result.skipped };
          return { success: true, sent: result.sent };
     });
}
