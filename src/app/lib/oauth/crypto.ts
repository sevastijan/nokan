/**
 * Secret handling for the OAuth server: hashing, random tokens and PKCE.
 *
 * @module lib/oauth/crypto
 */

import { createHash, randomBytes, timingSafeEqual } from 'crypto';

/** Prefixes of the secrets this server issues. */
export type TokenPrefix = 'nmcp_at' | 'nmcp_rt' | 'nmcp_code';

/**
 * SHA-256 hex digest. Secrets are stored only in this form.
 *
 * @param raw - Raw secret
 * @returns 64-character hex digest
 */
export function hashSecret(raw: string): string {
     return createHash('sha256').update(raw).digest('hex');
}

/**
 * 32 random bytes encoded as base64url, with a type prefix.
 *
 * @param prefix - Secret type prefix
 * @returns Raw secret, e.g. `nmcp_at_...`
 * @example randomToken('nmcp_at') // "nmcp_at_Q2x...".
 */
export function randomToken(prefix: TokenPrefix): string {
     return `${prefix}_${randomBytes(32).toString('base64url')}`;
}

/**
 * Verifies a PKCE code verifier against a stored S256 challenge (RFC 7636).
 * The "plain" method is intentionally unsupported.
 *
 * @param verifier - Code verifier sent to the token endpoint
 * @param challenge - Code challenge stored with the authorization code
 * @returns True when they match
 */
export function verifyPkce(verifier: string, challenge: string): boolean {
     if (!verifier || !challenge) return false;
     const computed = Buffer.from(createHash('sha256').update(verifier).digest('base64url'));
     const expected = Buffer.from(challenge);
     if (computed.length !== expected.length) return false;
     return timingSafeEqual(computed, expected);
}
