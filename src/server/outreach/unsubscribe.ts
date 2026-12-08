/**
 * Unsubscribe links. Each enrollment gets a signed token, so the public
 * unsubscribe page needs no login and cannot be used to enumerate contacts.
 *
 * @module server/outreach/unsubscribe
 */

import { createHmac, timingSafeEqual } from 'node:crypto';
import { getAppUrl } from '@/app/lib/oauth/config';

/**
 * @returns HMAC key for unsubscribe tokens.
 */
function secret(): string {
     const s = process.env.OUTREACH_ENCRYPTION_KEY || process.env.NEXTAUTH_SECRET;
     if (!s) throw new Error('Set NEXTAUTH_SECRET to sign unsubscribe links');
     return `outreach-unsubscribe:${s}`;
}

/**
 * @param enrollmentId - Enrollment.
 * @returns Short signature for the id.
 */
function sign(enrollmentId: string): string {
     return createHmac('sha256', secret()).update(enrollmentId).digest('base64url').slice(0, 22);
}

/**
 * @param enrollmentId - Enrollment id (or "preview" for previews).
 * @returns Token "<id>.<signature>".
 */
export function unsubscribeToken(enrollmentId: string): string {
     return `${enrollmentId}.${sign(enrollmentId)}`;
}

/**
 * @param token - Token from the link.
 * @returns The enrollment id when the signature matches, else null.
 */
export function readUnsubscribeToken(token: string | null | undefined): string | null {
     if (!token) return null;
     const [id, sig] = token.split('.');
     if (!id || !sig) return null;
     const expected = Buffer.from(sign(id));
     const given = Buffer.from(sig);
     return expected.length === given.length && timingSafeEqual(expected, given) ? id : null;
}

/**
 * @param enrollmentId - Enrollment id.
 * @returns Public unsubscribe URL.
 */
export function unsubscribeUrlFor(enrollmentId: string): string {
     return `${getAppUrl()}/u/${unsubscribeToken(enrollmentId)}`;
}
