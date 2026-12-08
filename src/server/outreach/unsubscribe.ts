/**
 * Unsubscribe links. Each enrollment gets a signed token, so the public
 * unsubscribe page needs no login and cannot be used to enumerate contacts.
 *
 * @module server/outreach/unsubscribe
 */

import { getAppUrl } from '@/app/lib/oauth/config';
import { readSignedId, signId } from './signedId';

/** Key namespace of outreach unsubscribe links (kept, so sent links stay valid). */
const NAMESPACE = 'outreach-unsubscribe';

/**
 * @param enrollmentId - Enrollment id (or "preview" for previews).
 * @returns Token "<id>.<signature>".
 */
export function unsubscribeToken(enrollmentId: string): string {
     return signId(NAMESPACE, enrollmentId);
}

/**
 * @param token - Token from the link.
 * @returns The enrollment id when the signature matches, else null.
 */
export function readUnsubscribeToken(token: string | null | undefined): string | null {
     return readSignedId(NAMESPACE, token);
}

/**
 * @param enrollmentId - Enrollment id.
 * @returns Public unsubscribe URL.
 */
export function unsubscribeUrlFor(enrollmentId: string): string {
     return `${getAppUrl()}/u/${unsubscribeToken(enrollmentId)}`;
}
