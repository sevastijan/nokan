/**
 * Signed, expiring `state` values for OAuth round trips to third parties
 * (Slack install). The payload is readable but cannot be forged or replayed
 * after it expires.
 *
 * @module server/http/signedState
 */

import { createHmac, timingSafeEqual } from 'node:crypto';

/** Default lifetime of a state value. */
const TTL_MS = 10 * 60 * 1000;

/**
 * @returns Signing key derived from NEXTAUTH_SECRET
 * @throws Error when NEXTAUTH_SECRET is not set
 */
function key(): string {
     const secret = process.env.NEXTAUTH_SECRET;
     if (!secret) throw new Error('NEXTAUTH_SECRET is not set');
     return `oauth-state:${secret}`;
}

/**
 * @param body - Encoded payload
 * @returns base64url HMAC-SHA256 of the payload
 */
function sign(body: string): string {
     return createHmac('sha256', key()).update(body).digest('base64url');
}

/**
 * @param payload - JSON-serialisable data
 * @param now - Current time (tests)
 * @returns `<payload>.<signature>`
 */
export function createState(payload: Record<string, unknown>, now = Date.now()): string {
     const body = Buffer.from(JSON.stringify({ ...payload, exp: now + TTL_MS })).toString('base64url');
     return `${body}.${sign(body)}`;
}

/**
 * @param state - Value from the callback
 * @param now - Current time (tests)
 * @returns The payload, or null when forged, malformed or expired
 */
export function readState<T extends Record<string, unknown>>(state: string | null, now = Date.now()): T | null {
     if (!state) return null;
     const [body, signature] = state.split('.');
     if (!body || !signature) return null;
     const expected = Buffer.from(sign(body));
     const given = Buffer.from(signature);
     if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
     try {
          const payload = JSON.parse(Buffer.from(body, 'base64url').toString()) as T & { exp?: number };
          if (typeof payload.exp !== 'number' || payload.exp < now) return null;
          return payload;
     } catch {
          return null;
     }
}
