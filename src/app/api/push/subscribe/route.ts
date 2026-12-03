/**
 * Web push subscriptions of the signed-in user: save (POST) and remove (DELETE).
 *
 * @module app/api/push/subscribe
 */

import { NextRequest } from 'next/server';
import { withUser } from '@/server/http/route';
import { badRequest } from '@/server/rpc/errors';

export const dynamic = 'force-dynamic';

/**
 * @param req - Incoming request (JSON: { subscription: PushSubscriptionJSON })
 * @returns { success: true }
 */
export async function POST(req: NextRequest) {
     return withUser('push/subscribe', async ({ db, user }) => {
          const body = (await req.json().catch(() => ({}))) as { subscription?: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } };
          const sub = body.subscription;
          const endpoint = sub?.endpoint;
          const p256dh = sub?.keys?.p256dh;
          const auth = sub?.keys?.auth;
          if (typeof endpoint !== 'string' || !/^https:\/\//.test(endpoint) || typeof p256dh !== 'string' || typeof auth !== 'string') throw badRequest('Invalid subscription');
          await db.push_subscriptions.upsert({
               where: { user_id_endpoint: { user_id: user.id, endpoint } },
               update: { p256dh, auth },
               create: { user_id: user.id, endpoint, p256dh, auth },
          });
          return { success: true };
     });
}

/**
 * @param req - Incoming request (JSON: { endpoint })
 * @returns { success: true }
 */
export async function DELETE(req: NextRequest) {
     return withUser('push/subscribe', async ({ db, user }) => {
          const body = (await req.json().catch(() => ({}))) as { endpoint?: unknown };
          if (typeof body.endpoint !== 'string' || !body.endpoint) throw badRequest('Missing endpoint');
          await db.push_subscriptions.deleteMany({ where: { user_id: user.id, endpoint: body.endpoint } });
          return { success: true };
     });
}
