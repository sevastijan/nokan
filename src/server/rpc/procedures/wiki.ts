/**
 * Wiki: the workspace wiki (pages without a board) and per-board wikis.
 *
 * @module server/rpc/procedures/wiki
 */

import type { WikiComment, WikiPage } from '@/app/types/wikiTypes';
import type { Db } from '@/server/db/client';
import type { CurrentUser } from '@/server/auth/current-user';
import { procedure } from '../procedure';
import { badRequest, forbidden, notFound } from '../errors';
import { serialize } from '@/server/db/serialize';
import { accessibleBoardIds, assertBoardAccess } from '@/server/auth/access';
import { isManager } from '@/server/auth/current-user';
import { getShareSettings, sendShareLink, updateShareSettings, type ShareSettings, type ShareSettingsInput } from '@/server/services/wikiShare';
import { invitationBaseUrl, resendMailer } from '@/server/services/invitations';
import { addPageComment, deletePageComment, getComment, listPageComments, resolvePageThread } from '@/server/services/wikiComments';

/** List columns (no content). */
const LIST_SELECT = { id: true, title: true, icon: true, parent_id: true, sort_order: true, created_by: true, updated_by: true, created_at: true, updated_at: true, board_id: true } as const;

/**
 * Removes the share password hash from a page sent to the browser.
 *
 * @param page - Serialized page
 * @returns The page without secrets
 */
function withoutSecrets(page: WikiPage): WikiPage {
     const rest = { ...page } as WikiPage & { share_password_hash?: unknown };
     delete rest.share_password_hash;
     return rest;
}

/**
 * Checks access to the wiki a page (or a new page) belongs to.
 *
 * @param db - Prisma client.
 * @param user - Caller.
 * @param boardId - Board of the page, null for the workspace wiki.
 */
async function assertWikiScope(db: Db, user: CurrentUser, boardId: string | null): Promise<void> {
     if (boardId) await assertBoardAccess(db, user, boardId);
}

/**
 * Loads a page and checks access to its wiki.
 *
 * @param db - Prisma client.
 * @param user - Caller.
 * @param id - Page id.
 * @returns The page's board id.
 */
async function assertPageAccess(db: Db, user: CurrentUser, id: string): Promise<string | null> {
     const page = await db.wiki_pages.findUnique({ where: { id }, select: { board_id: true } });
     if (!page) throw notFound('Page not found');
     await assertWikiScope(db, user, page.board_id);
     return page.board_id;
}

/**
 * Creates a page at the end of its siblings. A child goes into its parent's wiki.
 *
 * @param db - Prisma client.
 * @param user - Caller (becomes the author).
 * @param input - Title, icon, parent and board.
 * @returns The new page.
 */
async function createPage(db: Db, user: CurrentUser, input: { title?: string; parent_id?: string | null; icon?: string; board_id: string | null }): Promise<WikiPage> {
     let boardId = input.board_id;
     if (input.parent_id) {
          const parentBoard = await assertPageAccess(db, user, input.parent_id);
          if (parentBoard !== boardId) throw badRequest('Parent page belongs to another wiki');
          boardId = parentBoard;
     } else {
          await assertWikiScope(db, user, boardId);
     }
     const last = await db.wiki_pages.findFirst({
          where: input.parent_id ? { parent_id: input.parent_id } : { parent_id: null, board_id: boardId },
          orderBy: { sort_order: 'desc' },
          select: { sort_order: true },
     });
     const row = await db.wiki_pages.create({
          data: { title: input.title, icon: input.icon, parent_id: input.parent_id ?? null, board_id: boardId, created_by: user.id, sort_order: (last?.sort_order ?? -1) + 1 },
     });
     return serialize<WikiPage>('wiki_pages', row);
}

export const wikiProcedures = {
     getWikiPages: procedure<void, WikiPage[]>(async ({ db }) => {
          const rows = await db.wiki_pages.findMany({ where: { board_id: null }, select: LIST_SELECT, orderBy: { sort_order: 'asc' } });
          return serialize<WikiPage[]>('wiki_pages', rows);
     }),

     getWikiBoardPages: procedure<string, WikiPage[]>(async ({ db, user }, boardId) => {
          await assertBoardAccess(db, user, boardId);
          const rows = await db.wiki_pages.findMany({ where: { board_id: boardId }, select: LIST_SELECT, orderBy: { sort_order: 'asc' } });
          return serialize<WikiPage[]>('wiki_pages', rows);
     }),

     /** Pages of every wiki the caller can open; the workspace wiki belongs to managers. */
     getAllWikiPages: procedure<void, WikiPage[]>(async ({ db, user }) => {
          const boards = await accessibleBoardIds(db, user.id);
          const rows = await db.wiki_pages.findMany({
               where: { OR: [{ board_id: { in: [...boards] } }, ...(isManager(user) ? [{ board_id: null }] : [])] },
               select: LIST_SELECT,
               orderBy: { sort_order: 'asc' },
          });
          return serialize<WikiPage[]>('wiki_pages', rows);
     }),

     getWikiPageById: procedure<string, WikiPage>(async ({ db, user }, id) => {
          await assertPageAccess(db, user, id);
          return withoutSecrets(serialize<WikiPage>('wiki_pages', await db.wiki_pages.findUnique({ where: { id } })));
     }),

     createWikiPage: procedure<{ title?: string; parent_id?: string | null; icon?: string; created_by?: string }, WikiPage>(async ({ db, user }, input) => createPage(db, user, { ...input, board_id: null })),

     createWikiBoardPage: procedure<{ title?: string; parent_id?: string | null; icon?: string; created_by?: string; board_id: string }, WikiPage>(async ({ db, user }, input) => createPage(db, user, input)),

     /** Updates title, icon or content; records the editor. */
     updateWikiPage: procedure<{ id: string; data: Partial<WikiPage> }, WikiPage>(async ({ db, user }, { id, data }) => {
          await assertPageAccess(db, user, id);
          const fields: { title?: string; icon?: string | null; content?: object } = {};
          if (data.title !== undefined) fields.title = data.title;
          if (data.icon !== undefined) fields.icon = data.icon;
          if (data.content !== undefined) fields.content = data.content as object;
          const row = await db.wiki_pages.update({ where: { id }, data: { ...fields, updated_by: user.id, updated_at: new Date() } });
          return withoutSecrets(serialize<WikiPage>('wiki_pages', row));
     }),

     deleteWikiPage: procedure<string, null>(async ({ db, user }, id) => {
          await assertPageAccess(db, user, id);
          await db.wiki_pages.delete({ where: { id } });
          return null;
     }),

     /** Moves pages within one wiki (parent and order). */
     reorderWikiPages: procedure<{ pages: { id: string; parent_id: string | null; sort_order: number }[] }, null>(async ({ db, user }, { pages }) => {
          const ids = [...new Set(pages.flatMap((p) => [p.id, ...(p.parent_id ? [p.parent_id] : [])]))];
          const rows = await db.wiki_pages.findMany({ where: { id: { in: ids } }, select: { id: true, board_id: true } });
          if (rows.length !== ids.length) throw notFound('Page not found');
          const boards = new Set(rows.map((r) => r.board_id));
          if (boards.size > 1) throw badRequest('Pages belong to different wikis');
          await assertWikiScope(db, user, rows[0]?.board_id ?? null);
          await db.$transaction(pages.map((p) => db.wiki_pages.update({ where: { id: p.id }, data: { parent_id: p.parent_id, sort_order: p.sort_order } })));
          return null;
     }),

     /** Comments of a page, oldest first (roots and replies). */
     getWikiComments: procedure<string, WikiComment[]>(async ({ db, user }, pageId) => {
          await assertPageAccess(db, user, pageId);
          return listPageComments(db, pageId);
     }),

     /** New thread (optionally pinned to a block and quoting a passage) or a reply; "@Midas" / "@Calliope" tag an AI agent. */
     createWikiComment: procedure<{ page_id: string; parent_id?: string | null; content: string; quote?: string | null; block_id?: string | null }, WikiComment>(async ({ db, user }, input) => {
          await assertPageAccess(db, user, input.page_id);
          return addPageComment(db, { pageId: input.page_id, parentId: input.parent_id, userId: user.id, content: input.content, quote: input.quote, blockId: input.block_id, source: 'user' });
     }),

     /** Deletes a comment: its author or a manager. A thread's root takes the replies with it. */
     deleteWikiComment: procedure<string, null>(async ({ db, user }, id) => {
          const comment = await getComment(db, id);
          await assertPageAccess(db, user, comment.page_id);
          if (comment.author.id !== user.id && !isManager(user)) throw forbidden('Only the author can delete a comment');
          await deletePageComment(db, id);
          return null;
     }),

     /** Resolves a thread or opens it again. */
     resolveWikiThread: procedure<{ id: string; resolved: boolean }, null>(async ({ db, user }, { id, resolved }) => {
          const comment = await getComment(db, id);
          await assertPageAccess(db, user, comment.page_id);
          await resolvePageThread(db, comment.root_id, resolved);
          return null;
     }),

     /** Settings of a page's public link (no secrets). */
     getWikiShareSettings: procedure<string, ShareSettings>(async ({ db, user }, id) => {
          await assertPageAccess(db, user, id);
          return getShareSettings(db, id);
     }),

     /**
      * Public read-only link of a page: turn on (keeps an existing link), turn
      * off, replace (regenerate: the old link stops working), or change its
      * options (expiry, password, subpages, indexing, embedding).
      */
     setWikiPageSharing: procedure<ShareSettingsInput & { id: string }, ShareSettings>(async ({ db, user }, { id, ...input }) => {
          await assertPageAccess(db, user, id);
          return updateShareSettings(db, id, input);
     }),

     /** E-mails the page's public link to people outside the project (max 10 at once). */
     sendWikiShareLink: procedure<{ id: string; emails: string[]; note?: string | null }, { sent: string[]; failed: string[] }>(async ({ db, user }, { id, emails, note }) => {
          await assertPageAccess(db, user, id);
          if (!Array.isArray(emails)) throw badRequest('emails must be a list');
          return sendShareLink(db, { pageId: id, sender: { id: user.id, name: user.name, email: user.email }, emails: emails.map(String), note, baseUrl: invitationBaseUrl() }, (mail) => resendMailer({ ...mail, replyTo: user.email }));
     }),
};
