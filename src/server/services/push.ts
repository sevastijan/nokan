/**
 * Web push delivery: honours the user's push preferences, sends to every
 * subscribed device and removes expired subscriptions.
 *
 * @module server/services/push
 */

import webpush from 'web-push';
import type { Db } from '@/server/db/client';

/** Push message for one user. */
export interface PushPayload {
     userId: string;
     title: string;
     body: string;
     url?: string;
     tag?: string;
     type: 'notification' | 'chat';
     /** Number shown on the app icon; omitted leaves it as it is. */
     badge?: number;
}

/** Outcome of a push attempt. */
export type PushResult = { sent: number } | { skipped: 'push_disabled' | 'push_chat_disabled' | 'no_subscriptions' | 'not_configured' };

/** Minimal sender interface, injectable for tests. */
export type PushSender = (subscription: { endpoint: string; keys: { p256dh: string; auth: string } }, body: string) => Promise<unknown>;

let vapidReady: boolean | null = null;

/**
 * Configures VAPID once; false when the keys are not set (push disabled).
 *
 * @returns Whether web push can be used.
 */
function ensureVapid(): boolean {
     if (vapidReady !== null) return vapidReady;
     const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
     const priv = process.env.VAPID_PRIVATE_KEY;
     vapidReady = Boolean(pub && priv);
     if (vapidReady) webpush.setVapidDetails('mailto:noreply@nokan.app', pub!, priv!);
     return vapidReady;
}

/**
 * Sends a push message to all of a user's devices.
 *
 * @param db - Prisma client.
 * @param payload - Recipient and message.
 * @param sender - Push transport; defaults to web-push with VAPID from env.
 * @returns How many devices got it, or why nothing was sent.
 */
export async function sendPush(db: Db, payload: PushPayload, sender?: PushSender): Promise<PushResult> {
     const prefs = await db.notification_preferences.findUnique({ where: { user_id: payload.userId }, select: { push_enabled: true, push_chat_enabled: true } });
     if (payload.type === 'notification' && prefs && !prefs.push_enabled) return { skipped: 'push_disabled' };
     if (payload.type === 'chat' && prefs && !prefs.push_chat_enabled) return { skipped: 'push_chat_disabled' };

     const subscriptions = await db.push_subscriptions.findMany({ where: { user_id: payload.userId }, select: { id: true, endpoint: true, p256dh: true, auth: true } });
     if (subscriptions.length === 0) return { skipped: 'no_subscriptions' };

     let send = sender;
     if (!send) {
          if (!ensureVapid()) return { skipped: 'not_configured' };
          send = (sub, body) => webpush.sendNotification(sub, body);
     }

     const body = JSON.stringify({ title: payload.title, body: payload.body, url: payload.url || '/', tag: payload.tag || `${payload.type}-${Date.now()}`, badge: payload.badge });
     const expired: string[] = [];
     await Promise.allSettled(
          subscriptions.map(async (sub) => {
               try {
                    await send!({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, body);
               } catch (err) {
                    const status = (err as { statusCode?: number })?.statusCode;
                    // 410 Gone or 404: the browser dropped the subscription
                    if (status === 410 || status === 404) expired.push(sub.id);
               }
          }),
     );
     if (expired.length) await db.push_subscriptions.deleteMany({ where: { id: { in: expired } } });
     return { sent: subscriptions.length - expired.length };
}

/**
 * Fire-and-forget variant: never throws, logs failures.
 *
 * @param db - Prisma client.
 * @param payload - Recipient and message.
 */
export async function sendPushSafely(db: Db, payload: PushPayload): Promise<void> {
     try {
          await sendPush(db, payload);
     } catch (err) {
          console.error('[push] send failed', { userId: payload.userId, err });
     }
}
