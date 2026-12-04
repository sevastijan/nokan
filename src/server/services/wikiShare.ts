/**
 * Public read-only links to documentation pages. A page is public only after
 * someone turns sharing on; the link carries a random token that cannot be
 * guessed, and turning sharing off (or making a new link) invalidates it.
 *
 * @module server/services/wikiShare
 */

import { randomBytes } from 'node:crypto';
import type { Db } from '@/server/db/client';

/** Shape of a share token: 43 URL-safe characters (32 random bytes). */
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

/**
 * @returns A new random share token
 */
export function newShareToken(): string {
     return randomBytes(32).toString('base64url');
}

/**
 * Turns a page's public link on or off, or replaces it.
 *
 * @param db - Prisma client
 * @param pageId - Page id (access already checked)
 * @param opts - enabled: link on/off; regenerate: replace an existing link
 * @returns The current token, null when sharing is off
 */
export async function setPageSharing(db: Db, pageId: string, opts: { enabled: boolean; regenerate?: boolean }): Promise<string | null> {
     if (!opts.enabled) {
          await db.wiki_pages.update({ where: { id: pageId }, data: { share_token: null } });
          return null;
     }
     const page = await db.wiki_pages.findUniqueOrThrow({ where: { id: pageId }, select: { share_token: true } });
     if (page.share_token && !opts.regenerate) return page.share_token;
     const token = newShareToken();
     await db.wiki_pages.update({ where: { id: pageId }, data: { share_token: token } });
     return token;
}

/** What a public link shows. */
export interface SharedPage {
     title: string;
     icon: string | null;
     content: unknown;
     updated_at: string | null;
}

/**
 * Page behind a public link.
 *
 * @param db - Prisma client
 * @param token - Token from the URL (untrusted)
 * @returns The page, or null when the token is malformed, unknown or revoked
 */
export async function getSharedPage(db: Db, token: string): Promise<SharedPage | null> {
     if (!TOKEN_RE.test(token)) return null;
     const page = await db.wiki_pages.findUnique({ where: { share_token: token }, select: { title: true, icon: true, content: true, updated_at: true } });
     if (!page) return null;
     return { title: page.title, icon: page.icon, content: page.content, updated_at: page.updated_at?.toISOString() ?? null };
}
