/**
 * Newsletter lists belong to an outreach space, so access follows the space's
 * roles: viewers see lists and counts, senders manage subscribers and issues,
 * admins manage list settings.
 *
 * @module server/newsletter/lists
 */

import { randomBytes } from 'node:crypto';
import type { Db } from '@/server/db/client';
import type { CurrentUser } from '@/server/auth/current-user';
import { badRequest, notFound } from '@/server/rpc/errors';
import { assertOutreachRole, requireId, type OutreachRole } from '@/server/outreach/access';

/** Simple address check used across the module. */
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * @param value - Anything.
 * @returns Whether it looks like an e-mail address.
 */
export function isEmail(value: unknown): boolean {
     return typeof value === 'string' && value.length <= 254 && EMAIL_RE.test(value);
}

/**
 * Loads a list and checks the caller's role in its space. Unknown lists and
 * lists of other spaces both answer 404.
 *
 * @param db - Prisma client.
 * @param user - Caller.
 * @param listId - List.
 * @param min - Weakest role allowed.
 * @returns The list.
 */
export async function assertListRole(db: Db, user: CurrentUser, listId: unknown, min: OutreachRole) {
     const id = requireId(listId, 'list id');
     const list = await db.newsletter_lists.findUnique({ where: { id } });
     if (!list) throw notFound('Newsletter list not found');
     await assertOutreachRole(db, user, list.workspace_id, min);
     return list;
}

/**
 * @returns Random public key of a list ("nl_" + 24 url-safe characters).
 */
export function newPublicKey(): string {
     return `nl_${randomBytes(18).toString('base64url')}`;
}

/**
 * Normalises the sites allowed to call the subscribe API.
 *
 * @param values - Origins as typed (with or without a path).
 * @returns Origins like "https://heywesele.pl".
 * @throws 400 for anything that is not https (http only for localhost).
 */
export function normaliseOrigins(values: unknown): string[] {
     if (values == null) return [];
     if (!Array.isArray(values)) throw badRequest('allowed_origins must be a list');
     const out = new Set<string>();
     for (const raw of values) {
          const text = String(raw ?? '').trim();
          if (!text) continue;
          let url: URL;
          try {
               url = new URL(text);
          } catch {
               throw badRequest(`Niepoprawna domena: ${text.slice(0, 80)}`);
          }
          const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
          if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) throw badRequest(`Domena musi zaczynać się od https://: ${text.slice(0, 80)}`);
          out.add(url.origin);
     }
     if (out.size > 20) throw badRequest('Najwyżej 20 domen');
     return [...out];
}

/**
 * @param value - URL or empty.
 * @returns The https URL or null.
 * @throws 400 for other schemes.
 */
export function optionalHttpsUrl(value: unknown): string | null {
     const text = typeof value === 'string' ? value.trim() : '';
     if (!text) return null;
     try {
          const url = new URL(text);
          if (url.protocol === 'https:') return url.toString();
     } catch {
          /* falls through to the error */
     }
     throw badRequest('Adres musi zaczynać się od https://');
}

/**
 * @param value - Address or empty.
 * @param what - Field name for the error.
 * @returns Lower-case address or null.
 */
export function optionalEmail(value: unknown, what: string): string | null {
     const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
     if (!text) return null;
     if (!isEmail(text)) throw badRequest(`Niepoprawny adres: ${what}`);
     return text;
}

/**
 * @param value - Text or empty.
 * @param max - Longest allowed length.
 * @returns Trimmed text or null.
 */
export function optionalText(value: unknown, max: number): string | null {
     const text = typeof value === 'string' ? value.trim() : '';
     return text ? text.slice(0, max) : null;
}

/**
 * @param value - Colour as typed, e.g. "#1F3326" or "1f3326".
 * @param what - Field name for the error.
 * @returns Upper-case "#RRGGBB" or null when empty.
 * @throws 400 for anything else.
 */
export function optionalHexColor(value: unknown, what: string): string | null {
     const text = typeof value === 'string' ? value.trim() : '';
     if (!text) return null;
     const hex = text.startsWith('#') ? text : `#${text}`;
     if (!/^#[0-9a-fA-F]{6}$/.test(hex)) throw badRequest(`Kolor w formacie #RRGGBB: ${what}`);
     return hex.toUpperCase();
}
