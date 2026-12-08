/**
 * Public links of newsletter e-mails: confirmation of a subscription and
 * unsubscribe. Both are signed subscriber ids under their own key namespace.
 *
 * @module server/newsletter/links
 */

import { getAppUrl } from '@/app/lib/oauth/config';
import { readSignedId, signId } from '@/server/outreach/signedId';

const CONFIRM = 'newsletter-confirm';
const UNSUBSCRIBE = 'newsletter-unsubscribe';

/**
 * @param subscriberId - Subscriber.
 * @returns Confirmation URL.
 */
export function confirmUrl(subscriberId: string): string {
     return `${getAppUrl()}/n/c/${signId(CONFIRM, subscriberId)}`;
}

/**
 * @param subscriberId - Subscriber.
 * @returns Unsubscribe URL (page and RFC 8058 one-click target).
 */
export function newsletterUnsubscribeUrl(subscriberId: string): string {
     return `${getAppUrl()}/n/u/${signId(UNSUBSCRIBE, subscriberId)}`;
}

/**
 * @param token - Token from a confirmation link.
 * @returns Subscriber id or null.
 */
export function readConfirmToken(token: string | null | undefined): string | null {
     return readSignedId(CONFIRM, token);
}

/**
 * @param token - Token from an unsubscribe link.
 * @returns Subscriber id or null.
 */
export function readNewsletterUnsubscribeToken(token: string | null | undefined): string | null {
     return readSignedId(UNSUBSCRIBE, token);
}
