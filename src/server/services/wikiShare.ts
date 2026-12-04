/**
 * Public read-only links to documentation pages. A page is public only after
 * someone turns sharing on; the link carries a random token that cannot be
 * guessed, and turning sharing off (or making a new link) invalidates it.
 *
 * Options of a link: expiry date, password, subpages readable through the same
 * link, search engine indexing, embedding in an iframe, a view counter and
 * sending the link by e-mail (recipients are listed for the owner).
 *
 * @module server/services/wikiShare
 */

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { Db } from '@/server/db/client';
import { badRequest } from '@/server/rpc/errors';

/** Shape of a share token: 43 URL-safe characters (32 random bytes). */
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const BCRYPT_ROUNDS = 10;
/** Most addresses per send, to keep the feature from becoming a mailer. */
export const MAX_RECIPIENTS = 10;
const MIN_PASSWORD = 4;
const MAX_PASSWORD = 200;

/**
 * @returns A new random share token
 */
export function newShareToken(): string {
     return randomBytes(32).toString('base64url');
}

/** Link settings shown to board members (never the password hash). */
export interface ShareSettings {
     share_token: string | null;
     expires_at: string | null;
     has_password: boolean;
     include_children: boolean;
     allow_indexing: boolean;
     allow_embed: boolean;
     views: number;
     last_viewed_at: string | null;
     recipients: Array<{ email: string; sent_at: string; sent_by: string | null }>;
}

/** Changes to a link; omitted fields stay as they are. */
export interface ShareSettingsInput {
     enabled?: boolean;
     /** New token: the old link stops working and the counter restarts. */
     regenerate?: boolean;
     /** ISO time, or null for no expiry. */
     expires_at?: string | null;
     /** New password, or null / "" to remove it. */
     password?: string | null;
     include_children?: boolean;
     allow_indexing?: boolean;
     allow_embed?: boolean;
}

const SETTINGS_SELECT = {
     share_token: true,
     share_expires_at: true,
     share_password_hash: true,
     share_include_children: true,
     share_allow_indexing: true,
     share_allow_embed: true,
     share_views: true,
     share_last_viewed_at: true,
     share_recipients: { select: { email: true, sent_at: true, users: { select: { name: true, custom_name: true, email: true } } }, orderBy: { sent_at: 'desc' as const }, take: 50 },
} as const;

/**
 * Current link settings of a page.
 *
 * @param db - Prisma client
 * @param pageId - Page id (access already checked)
 * @returns Settings without secrets
 */
export async function getShareSettings(db: Db, pageId: string): Promise<ShareSettings> {
     const p = await db.wiki_pages.findUniqueOrThrow({ where: { id: pageId }, select: SETTINGS_SELECT });
     return {
          share_token: p.share_token,
          expires_at: p.share_expires_at?.toISOString() ?? null,
          has_password: !!p.share_password_hash,
          include_children: p.share_include_children,
          allow_indexing: p.share_allow_indexing,
          allow_embed: p.share_allow_embed,
          views: p.share_views,
          last_viewed_at: p.share_last_viewed_at?.toISOString() ?? null,
          recipients: p.share_recipients.map((r) => ({ email: r.email, sent_at: r.sent_at.toISOString(), sent_by: r.users?.custom_name || r.users?.name || r.users?.email || null })),
     };
}

/**
 * Turns a page's public link on or off, replaces it, or changes its options.
 *
 * @param db - Prisma client
 * @param pageId - Page id (access already checked)
 * @param input - Changes
 * @returns Settings after the change
 * @throws RpcError 400 for an invalid date or password
 */
export async function updateShareSettings(db: Db, pageId: string, input: ShareSettingsInput): Promise<ShareSettings> {
     const current = await db.wiki_pages.findUniqueOrThrow({ where: { id: pageId }, select: { share_token: true } });
     const data: Record<string, unknown> = {};

     if (input.enabled === false) data.share_token = null;
     else if (input.regenerate || (input.enabled && !current.share_token)) {
          data.share_token = newShareToken();
          data.share_views = 0;
          data.share_last_viewed_at = null;
     }
     if (input.expires_at !== undefined) {
          if (input.expires_at === null) data.share_expires_at = null;
          else {
               const at = new Date(input.expires_at);
               if (Number.isNaN(at.getTime())) throw badRequest('Invalid expiry date');
               if (at.getTime() <= Date.now()) throw badRequest('Expiry date must be in the future');
               data.share_expires_at = at;
          }
     }
     if (input.password !== undefined) {
          if (!input.password) data.share_password_hash = null;
          else {
               if (input.password.length < MIN_PASSWORD || input.password.length > MAX_PASSWORD) throw badRequest(`Password must have ${MIN_PASSWORD}-${MAX_PASSWORD} characters`);
               data.share_password_hash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
          }
     }
     if (input.include_children !== undefined) data.share_include_children = !!input.include_children;
     if (input.allow_indexing !== undefined) data.share_allow_indexing = !!input.allow_indexing;
     if (input.allow_embed !== undefined) data.share_allow_embed = !!input.allow_embed;

     if (Object.keys(data).length) await db.wiki_pages.update({ where: { id: pageId }, data });
     return getShareSettings(db, pageId);
}

/**
 * Secret used to sign "password entered" cookies.
 *
 * @returns Server secret
 */
function cookieSecret(): string {
     return process.env.NEXTAUTH_SECRET || 'nokan-dev-secret';
}

/**
 * Cookie proving the visitor entered the current password of a link. Changing
 * the password or the link invalidates it.
 *
 * @param token - Share token
 * @param passwordHash - Current password hash
 * @returns Cookie value
 */
export function unlockCookieValue(token: string, passwordHash: string): string {
     return createHmac('sha256', cookieSecret()).update(`${token}:${passwordHash}`).digest('base64url');
}

/**
 * @param token - Share token
 * @returns Name of the unlock cookie of that link
 */
export function unlockCookieName(token: string): string {
     return `nk_share_${token.slice(0, 16)}`;
}

/** Page shown through a link. */
export interface SharedPage {
     id: string;
     title: string;
     icon: string | null;
     content: unknown;
     updated_at: string | null;
}

/** Subpage listed in a shared tree. */
export interface SharedTreeItem {
     id: string;
     title: string;
     icon: string | null;
     parent_id: string | null;
}

/** Outcome of opening a link. */
export type ShareResolution =
     | { status: 'not_found' }
     | { status: 'expired' }
     | { status: 'password'; title: string }
     | {
            status: 'ok';
            root: SharedPage;
            page: SharedPage;
            /** Subpages of the root when the link includes them, else empty. */
            tree: SharedTreeItem[];
            allowIndexing: boolean;
            allowEmbed: boolean;
       };

/**
 * Descendants of a page (breadth first).
 *
 * @param db - Prisma client
 * @param rootId - Root page id
 * @returns Subpages with their parents
 */
async function descendants(db: Db, rootId: string): Promise<SharedTreeItem[]> {
     const out: SharedTreeItem[] = [];
     let level = [rootId];
     for (let depth = 0; level.length && depth < 20; depth++) {
          const rows = await db.wiki_pages.findMany({
               where: { parent_id: { in: level } },
               select: { id: true, title: true, icon: true, parent_id: true },
               orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }],
          });
          out.push(...rows);
          level = rows.map((r) => r.id);
     }
     return out;
}

/**
 * Opens a link: checks the token, expiry and password, and loads the page (the
 * shared page itself or, when subpages are included, one of its subpages).
 *
 * @param db - Prisma client
 * @param token - Token from the URL (untrusted)
 * @param opts - Subpage id from the URL and the visitor's unlock cookie
 * @returns What to show
 */
export async function resolveShare(db: Db, token: string, opts: { pageId?: string; cookie?: string } = {}): Promise<ShareResolution> {
     if (!TOKEN_RE.test(token) || (opts.pageId && !UUID_RE.test(opts.pageId))) return { status: 'not_found' };
     const root = await db.wiki_pages.findUnique({
          where: { share_token: token },
          select: { id: true, title: true, icon: true, content: true, updated_at: true, share_expires_at: true, share_password_hash: true, share_include_children: true, share_allow_indexing: true, share_allow_embed: true },
     });
     if (!root) return { status: 'not_found' };
     if (root.share_expires_at && root.share_expires_at.getTime() <= Date.now()) return { status: 'expired' };
     if (root.share_password_hash) {
          const expected = unlockCookieValue(token, root.share_password_hash);
          const ok = !!opts.cookie && opts.cookie.length === expected.length && timingSafeEqual(Buffer.from(opts.cookie), Buffer.from(expected));
          if (!ok) return { status: 'password', title: root.title };
     }

     const tree = root.share_include_children ? await descendants(db, root.id) : [];
     const toPage = (p: { id: string; title: string; icon: string | null; content: unknown; updated_at: Date | null }): SharedPage => ({ id: p.id, title: p.title, icon: p.icon, content: p.content, updated_at: p.updated_at?.toISOString() ?? null });
     let page = toPage(root);
     if (opts.pageId && opts.pageId !== root.id) {
          if (!tree.some((t) => t.id === opts.pageId)) return { status: 'not_found' };
          const sub = await db.wiki_pages.findUnique({ where: { id: opts.pageId }, select: { id: true, title: true, icon: true, content: true, updated_at: true } });
          if (!sub) return { status: 'not_found' };
          page = toPage(sub);
     }
     return { status: 'ok', root: toPage(root), page, tree, allowIndexing: root.share_allow_indexing, allowEmbed: root.share_allow_embed };
}

/** Failed password attempts per link in the current minute. */
const attempts = new Map<string, { count: number; resetAt: number }>();
const MAX_ATTEMPTS_PER_MINUTE = 10;

/**
 * Checks a password entered for a link (at most 10 tries a minute per link).
 *
 * @param db - Prisma client
 * @param token - Share token
 * @param password - Entered password
 * @returns Cookie value to set, null for a wrong password, "limited" when throttled
 */
export async function verifySharePassword(db: Db, token: string, password: string): Promise<string | null | 'limited'> {
     if (!TOKEN_RE.test(token)) return null;
     const now = Date.now();
     const entry = attempts.get(token);
     if (entry && entry.resetAt > now && entry.count >= MAX_ATTEMPTS_PER_MINUTE) return 'limited';
     const page = await db.wiki_pages.findUnique({ where: { share_token: token }, select: { share_password_hash: true } });
     if (!page?.share_password_hash) return null;
     if (await bcrypt.compare(password.slice(0, MAX_PASSWORD), page.share_password_hash)) {
          attempts.delete(token);
          return unlockCookieValue(token, page.share_password_hash);
     }
     attempts.set(token, entry && entry.resetAt > now ? { count: entry.count + 1, resetAt: entry.resetAt } : { count: 1, resetAt: now + 60_000 });
     return null;
}

/**
 * Counts a view of a shared page.
 *
 * @param db - Prisma client
 * @param token - Share token
 */
export async function recordShareView(db: Db, token: string): Promise<void> {
     await db.wiki_pages.updateMany({ where: { share_token: token }, data: { share_views: { increment: 1 }, share_last_viewed_at: new Date() } });
}

/** E-mail transport (Resend in production). */
export type ShareMailer = (mail: { to: string; subject: string; html: string; text: string }) => Promise<{ error?: string }>;

/**
 * Escapes text for HTML e-mail.
 *
 * @param s - Text
 * @returns Escaped text
 */
function esc(s: string): string {
     return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/**
 * E-mails the public link of a page to people outside the project and records
 * the recipients.
 *
 * @param db - Prisma client
 * @param input - Page, sender, addresses, optional note, link URL builder
 * @param mailer - E-mail transport
 * @returns Addresses sent to and failures
 * @throws RpcError 400 when the page is not shared or an address is invalid
 */
export async function sendShareLink(
     db: Db,
     input: { pageId: string; sender: { id: string; name: string | null; email: string }; emails: string[]; note?: string | null; baseUrl: string },
     mailer: ShareMailer
): Promise<{ sent: string[]; failed: string[] }> {
     const page = await db.wiki_pages.findUniqueOrThrow({ where: { id: input.pageId }, select: { title: true, share_token: true, share_password_hash: true, share_expires_at: true } });
     if (!page.share_token) throw badRequest('Turn the public link on first');
     const emails = [...new Set(input.emails.map((e) => e.trim().toLowerCase()).filter(Boolean))];
     if (!emails.length) throw badRequest('No e-mail address');
     if (emails.length > MAX_RECIPIENTS) throw badRequest(`At most ${MAX_RECIPIENTS} addresses at once`);
     const bad = emails.filter((e) => !EMAIL_RE.test(e) || e.length > 255);
     if (bad.length) throw badRequest(`Invalid e-mail: ${bad.join(', ')}`);

     const url = `${input.baseUrl}/share/docs/${page.share_token}`;
     const who = input.sender.name || input.sender.email;
     const note = input.note?.trim().slice(0, 1000);
     const extras = [page.share_password_hash ? 'Strona jest chroniona hasłem: poproś nadawcę o hasło.' : null, page.share_expires_at ? `Link działa do ${page.share_expires_at.toLocaleString('pl-PL', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Warsaw' })}.` : null].filter(Boolean) as string[];
     const subject = `${who} udostępnia Ci stronę „${page.title}”`;
     const html = `<p>${esc(who)} udostępnia Ci stronę dokumentacji <strong>${esc(page.title)}</strong> w Nokanie.</p>${note ? `<blockquote style="border-left:3px solid #00c281;margin:0;padding-left:12px;color:#444">${esc(note).replace(/\n/g, '<br>')}</blockquote>` : ''}<p><a href="${esc(url)}" style="display:inline-block;background:#00c281;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Otwórz stronę</a></p>${extras.map((x) => `<p style="color:#666;font-size:13px">${esc(x)}</p>`).join('')}<p style="color:#999;font-size:12px">Nie musisz mieć konta w Nokanie.</p>`;
     const text = [`${who} udostępnia Ci stronę dokumentacji „${page.title}” w Nokanie.`, note ? `\n${note}\n` : '', url, ...extras].join('\n');

     const sent: string[] = [];
     const failed: string[] = [];
     for (const to of emails) {
          const { error } = await mailer({ to, subject, html, text });
          (error ? failed : sent).push(to);
     }
     if (sent.length) await db.wiki_share_recipients.createMany({ data: sent.map((email) => ({ page_id: input.pageId, email, sent_by: input.sender.id })) });
     return { sent, failed };
}
