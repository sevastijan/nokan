/**
 * Signed ids for public links (unsubscribe, newsletter confirmation). The
 * signature is an HMAC of the id under a per-purpose key, so a link works
 * without a login and cannot be guessed or reused for another purpose.
 *
 * @module server/outreach/signedId
 */

import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * @param namespace - Purpose of the link, part of the key.
 * @returns HMAC key.
 * @throws When no server secret is set.
 */
function secret(namespace: string): string {
     const s = process.env.OUTREACH_ENCRYPTION_KEY || process.env.NEXTAUTH_SECRET;
     if (!s) throw new Error('Set NEXTAUTH_SECRET to sign public links');
     return `${namespace}:${s}`;
}

/**
 * @param namespace - Purpose of the link.
 * @param id - Row id.
 * @returns Short signature of the id.
 */
function sign(namespace: string, id: string): string {
     return createHmac('sha256', secret(namespace)).update(id).digest('base64url').slice(0, 22);
}

/**
 * @param namespace - Purpose of the link.
 * @param id - Row id.
 * @returns Token "<id>.<signature>".
 */
export function signId(namespace: string, id: string): string {
     return `${id}.${sign(namespace, id)}`;
}

/**
 * @param namespace - Purpose the token must have been made for.
 * @param token - Token from a link.
 * @returns The id when the signature matches, else null.
 */
export function readSignedId(namespace: string, token: string | null | undefined): string | null {
     if (!token) return null;
     const [id, sig] = token.split('.');
     if (!id || !sig) return null;
     const expected = Buffer.from(sign(namespace, id));
     const given = Buffer.from(sig);
     return expected.length === given.length && timingSafeEqual(expected, given) ? id : null;
}
