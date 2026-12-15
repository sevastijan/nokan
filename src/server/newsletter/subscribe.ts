/**
 * Double opt-in: a form saves the address as pending and sends a confirmation
 * link; only the click makes it "subscribed". Answers never reveal whether an
 * address is already on a list.
 *
 * @module server/newsletter/subscribe
 */

import type { Db } from '@/server/db/client';
import { isSuppressed } from '@/server/outreach/suppression';
import { maskEmail } from '@/server/outreach/optOut';
import { isEmail } from './lists';
import { confirmUrl } from './links';
import { confirmationMail, themeOfList, type MailTheme } from './mails';
import { formatFrom, getResendKey, sendEmail } from './resend';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Shortest gap between two confirmation e-mails to one address. */
export const CONFIRM_RESEND_MS = 10 * 60 * 1000;

/** Input of {@link subscribe}. */
export interface SubscribeInput {
     publicKey: string;
     email: string;
     name?: string | null;
     consentText?: string | null;
     origin: string | null;
     now?: Date;
}

/** Outcome of {@link subscribe}; the HTTP answer is the same for every "ok". */
export type SubscribeOutcome =
     | { kind: 'ok'; action: 'confirmation_sent' | 'already_subscribed' | 'throttled' | 'blocked' }
     | { kind: 'unknown_list' }
     | { kind: 'origin_not_allowed' }
     | { kind: 'invalid_email' }
     | { kind: 'not_configured' };

/**
 * Loads a list by its public key.
 *
 * @param db - Prisma client.
 * @param publicKey - Key from the form.
 * @returns The list with its space, or null.
 */
export async function listByKey(db: Db, publicKey: string) {
     if (!/^nl_[A-Za-z0-9_-]{10,60}$/.test(publicKey)) return null;
     return db.newsletter_lists.findUnique({ where: { public_key: publicKey }, include: { outreach_workspaces: true } });
}

/**
 * Handles a form submission.
 *
 * @param db - Prisma client.
 * @param input - Form fields and the request origin.
 * @returns What happened.
 */
export async function subscribe(db: Db, input: SubscribeInput): Promise<SubscribeOutcome> {
     const now = input.now ?? new Date();
     const list = await listByKey(db, input.publicKey);
     if (!list) return { kind: 'unknown_list' };
     if (input.origin && !list.allowed_origins.includes(input.origin)) return { kind: 'origin_not_allowed' };
     const email = String(input.email ?? '').trim().toLowerCase();
     if (!isEmail(email)) return { kind: 'invalid_email' };
     const apiKey = await getResendKey(db, list.workspace_id);
     if (!apiKey || !list.from_email) return { kind: 'not_configured' };
     if (await isSuppressed(db, list.workspace_id, email)) return { kind: 'ok', action: 'blocked' };

     const existing = await db.newsletter_subscribers.findUnique({ where: { list_id_email: { list_id: list.id, email } } });
     if (existing?.status === 'subscribed') return { kind: 'ok', action: 'already_subscribed' };
     if (existing && (existing.status === 'bounced' || existing.status === 'complained')) return { kind: 'ok', action: 'blocked' };
     if (existing?.confirm_sent_at && now.getTime() - existing.confirm_sent_at.getTime() < CONFIRM_RESEND_MS) return { kind: 'ok', action: 'throttled' };

     const name = typeof input.name === 'string' ? input.name.trim().slice(0, 120) || null : null;
     const consent = (typeof input.consentText === 'string' && input.consentText.trim().slice(0, 500)) || `Zapis przez formularz${input.origin ? ` na ${input.origin}` : ''}`;
     const row = existing
          ? await db.newsletter_subscribers.update({ where: { id: existing.id }, data: { status: 'pending', name: name ?? existing.name, source: 'form', consent_text: consent, consent_at: now, confirmed_at: null, unsubscribed_at: null, confirm_sent_at: now, updated_at: now } })
          : await db.newsletter_subscribers.create({ data: { list_id: list.id, email, name, status: 'pending', source: 'form', consent_text: consent, consent_at: now, confirm_sent_at: now, created_at: now, updated_at: now } });

     const mail = confirmationMail({ listName: list.name, legalFooter: list.outreach_workspaces.legal_footer, privacyUrl: list.outreach_workspaces.privacy_url, theme: themeOfList(list) }, confirmUrl(row.id), list.from_name);
     await sendEmail(apiKey, { from: formatFrom(list.from_name, list.from_email), to: [email], subject: mail.subject, html: mail.html, text: mail.text, ...(list.reply_to ? { reply_to: list.reply_to } : {}), tags: [{ name: 'kind', value: 'confirmation' }] });
     return { kind: 'ok', action: 'confirmation_sent' };
}

/** What a confirmation or unsubscribe page shows. */
export interface SubscriberPageInfo {
     listName: string;
     maskedEmail: string;
     status: string;
     privacyUrl: string | null;
     redirectUrl: string | null;
     /** Look of the list, used by the public confirm and unsubscribe pages. */
     theme: MailTheme;
     senderName: string | null;
}

/**
 * @param db - Prisma client.
 * @param subscriberId - Subscriber from a signed link.
 * @returns Page data, or null for an unknown subscriber.
 */
export async function subscriberPageInfo(db: Db, subscriberId: string): Promise<SubscriberPageInfo | null> {
     if (!UUID_RE.test(subscriberId)) return null;
     const row = await db.newsletter_subscribers.findUnique({ where: { id: subscriberId }, include: { newsletter_lists: { include: { outreach_workspaces: true } } } });
     if (!row) return null;
     return { listName: row.newsletter_lists.name, maskedEmail: maskEmail(row.email), status: row.status, privacyUrl: row.newsletter_lists.outreach_workspaces.privacy_url, redirectUrl: row.newsletter_lists.confirm_redirect_url, theme: themeOfList(row.newsletter_lists), senderName: row.newsletter_lists.from_name };
}

/**
 * Confirms a pending subscription. Unsubscribed, bounced and complained
 * addresses stay as they are: an old link cannot bring them back.
 *
 * @param db - Prisma client.
 * @param subscriberId - Subscriber from a signed link.
 * @param now - Clock.
 * @returns Page data after the change, or null for an unknown subscriber.
 */
export async function confirmSubscription(db: Db, subscriberId: string, now = new Date()): Promise<SubscriberPageInfo | null> {
     if (!UUID_RE.test(subscriberId)) return null;
     await db.newsletter_subscribers.updateMany({ where: { id: subscriberId, status: 'pending' }, data: { status: 'subscribed', confirmed_at: now, updated_at: now } });
     return subscriberPageInfo(db, subscriberId);
}

/**
 * Unsubscribes from one list.
 *
 * @param db - Prisma client.
 * @param subscriberId - Subscriber from a signed link.
 * @param now - Clock.
 * @returns Page data after the change, or null for an unknown subscriber.
 */
export async function unsubscribeSubscriber(db: Db, subscriberId: string, now = new Date()): Promise<SubscriberPageInfo | null> {
     if (!UUID_RE.test(subscriberId)) return null;
     await db.newsletter_subscribers.updateMany({ where: { id: subscriberId, status: { in: ['pending', 'subscribed'] } }, data: { status: 'unsubscribed', unsubscribed_at: now, updated_at: now } });
     return subscriberPageInfo(db, subscriberId);
}
