/**
 * Resend webhooks (delivered, bounced, complained). Resend signs them the
 * Svix way: HMAC-SHA256 of "<svix-id>.<svix-timestamp>.<body>" with the
 * base64 part of the "whsec_..." secret, sent as "v1,<base64>" entries in
 * svix-signature. A bounce or complaint takes the address off the list at once.
 *
 * @module server/newsletter/webhook
 */

import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Db } from '@/server/db/client';

/** Oldest accepted webhook timestamp, against replays. */
const TOLERANCE_S = 5 * 60;

/**
 * Checks a webhook signature.
 *
 * @param secret - "whsec_..." signing secret.
 * @param headers - svix-id, svix-timestamp and svix-signature.
 * @param body - Raw request body.
 * @param nowS - Clock in seconds.
 * @returns Whether one of the signatures matches and the timestamp is fresh.
 */
export function verifySvixSignature(secret: string, headers: { id: string | null; timestamp: string | null; signature: string | null }, body: string, nowS = Math.floor(Date.now() / 1000)): boolean {
     const { id, timestamp, signature } = headers;
     if (!id || !timestamp || !signature) return false;
     const ts = Number(timestamp);
     if (!Number.isFinite(ts) || Math.abs(nowS - ts) > TOLERANCE_S) return false;
     const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
     const expected = Buffer.from(createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest('base64'));
     return signature.split(' ').some((entry) => {
          const [version, sig] = entry.split(',');
          if (version !== 'v1' || !sig) return false;
          const given = Buffer.from(sig);
          return given.length === expected.length && timingSafeEqual(given, expected);
     });
}

/** The part of a Resend event this module reads. */
export interface ResendEvent {
     type?: string;
     data?: { email_id?: string; to?: string[] | string; tags?: Record<string, string> | Array<{ name: string; value: string }> };
}

/** What an event changed. */
export type WebhookOutcome = 'delivered' | 'bounced' | 'complained' | 'ignored';

/**
 * @param tags - Tags in either shape Resend uses.
 * @param name - Tag name.
 * @returns Its value.
 */
function tag(tags: NonNullable<ResendEvent['data']>['tags'], name: string): string | undefined {
     if (!tags) return undefined;
     if (Array.isArray(tags)) return tags.find((t) => t.name === name)?.value;
     return tags[name];
}

/**
 * Applies one event to deliveries and subscribers of a space.
 *
 * @param db - Prisma client.
 * @param workspaceId - Space the webhook belongs to.
 * @param event - Parsed event.
 * @param now - Clock.
 * @returns What changed.
 */
export async function applyResendEvent(db: Db, workspaceId: string, event: ResendEvent, now = new Date()): Promise<WebhookOutcome> {
     const kind = event.type === 'email.delivered' ? 'delivered' : event.type === 'email.bounced' ? 'bounced' : event.type === 'email.complained' ? 'complained' : null;
     if (!kind) return 'ignored';
     const data = event.data ?? {};
     const inSpace = { newsletter_issues: { newsletter_lists: { workspace_id: workspaceId } } };
     const deliveryId = tag(data.tags, 'delivery');
     const delivery =
          (data.email_id ? await db.newsletter_deliveries.findFirst({ where: { provider_message_id: data.email_id, ...inSpace } }) : null) ??
          (deliveryId && /^[0-9a-f-]{36}$/i.test(deliveryId) ? await db.newsletter_deliveries.findFirst({ where: { id: deliveryId, ...inSpace } }) : null);

     if (kind === 'delivered') {
          if (!delivery) return 'ignored';
          await db.newsletter_deliveries.updateMany({ where: { id: delivery.id, status: 'sent' }, data: { status: 'delivered', updated_at: now } });
          return 'delivered';
     }
     const status = kind;
     if (delivery) {
          await db.newsletter_deliveries.update({ where: { id: delivery.id }, data: { status, updated_at: now } });
          await db.newsletter_subscribers.updateMany({ where: { id: delivery.subscriber_id, status: { in: ['pending', 'subscribed'] } }, data: { status, ...(status === 'complained' ? { unsubscribed_at: now } : {}), updated_at: now } });
          return status;
     }
     // Confirmation e-mails have no delivery row: match the address on the space's lists
     const to = (Array.isArray(data.to) ? data.to : data.to ? [data.to] : []).map((e) => e.trim().toLowerCase());
     if (!to.length) return 'ignored';
     const res = await db.newsletter_subscribers.updateMany({ where: { email: { in: to }, status: 'pending', newsletter_lists: { workspace_id: workspaceId } }, data: { status, updated_at: now } });
     return res.count ? status : 'ignored';
}
