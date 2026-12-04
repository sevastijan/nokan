/**
 * Comments on documentation pages, shared by the UI procedures and the MCP
 * server. Callers check access to the page first; this module only reads and
 * writes comments.
 *
 * Threads are one level deep: a reply to a reply joins the root's thread. A
 * human comment that tags the agent (`@Midas`) is marked `mentions_agent`; when
 * the agent writes in the thread (source "mcp"), every mention waiting there is
 * marked handled.
 *
 * @module server/services/wikiComments
 */

import type { Db } from '@/server/db/client';
import type { WikiComment } from '@/app/types/wikiTypes';
import { mentionsAgent } from '@/lib/agent-mention';
import { findBlock, type BlockInfo } from '@/lib/blocknote-text';
import { badRequest, notFound } from '@/server/rpc/errors';

/** Longest comment accepted. */
export const MAX_COMMENT = 10_000;
/** Longest quoted passage kept with a thread. */
export const MAX_QUOTE = 500;
/** BlockNote block ids are short random strings. */
const BLOCK_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

/** Who wrote a comment. */
export type CommentSource = 'user' | 'mcp';

const COMMENT_SELECT = {
     id: true,
     page_id: true,
     parent_id: true,
     content: true,
     quote: true,
     block_id: true,
     source: true,
     mentions_agent: true,
     agent_handled_at: true,
     resolved_at: true,
     created_at: true,
     users: { select: { id: true, name: true, custom_name: true, email: true, image: true, custom_image: true } },
} as const;

type CommentRow = {
     id: string;
     page_id: string;
     parent_id: string | null;
     content: string;
     quote: string | null;
     block_id: string | null;
     source: string;
     mentions_agent: boolean;
     agent_handled_at: Date | null;
     resolved_at: Date | null;
     created_at: Date;
     users: { id: string; name: string | null; custom_name: string | null; email: string; image: string | null; custom_image: string | null } | null;
};

/**
 * Maps a row to the API shape.
 *
 * @param row - Selected comment row
 * @returns Comment with its author
 */
function toComment(row: CommentRow): WikiComment {
     const u = row.users;
     return {
          id: row.id,
          page_id: row.page_id,
          parent_id: row.parent_id,
          content: row.content,
          quote: row.quote,
          block_id: row.block_id,
          source: row.source,
          mentions_agent: row.mentions_agent,
          agent_handled_at: row.agent_handled_at?.toISOString() ?? null,
          resolved_at: row.resolved_at?.toISOString() ?? null,
          created_at: row.created_at.toISOString(),
          author: { id: u?.id ?? null, name: u?.custom_name || u?.name || u?.email || 'Usunięty użytkownik', avatar_url: u?.custom_image || u?.image || null },
     };
}

/**
 * All comments of a page, oldest first (roots and replies in one list).
 *
 * @param db - Prisma client
 * @param pageId - Page id
 * @returns Comments
 */
export async function listPageComments(db: Db, pageId: string): Promise<WikiComment[]> {
     const rows = await db.wiki_comments.findMany({ where: { page_id: pageId }, select: COMMENT_SELECT, orderBy: { created_at: 'asc' } });
     return rows.map(toComment);
}

/**
 * Loads one comment.
 *
 * @param db - Prisma client
 * @param id - Comment id
 * @returns The comment with its page's board
 * @throws RpcError 404 when it does not exist
 */
export async function getComment(db: Db, id: string): Promise<WikiComment & { board_id: string | null; root_id: string }> {
     const row = await db.wiki_comments.findUnique({ where: { id }, select: { ...COMMENT_SELECT, page: { select: { board_id: true } } } });
     if (!row) throw notFound('Comment not found');
     return { ...toComment(row), board_id: row.page.board_id, root_id: row.parent_id ?? row.id };
}

/**
 * Adds a comment or a reply. A reply to a reply goes to the root's thread.
 * A new thread may be pinned to a block of the page (`blockId`) and quote it.
 * An agent comment (source "mcp") marks the thread's waiting mentions handled.
 *
 * @param db - Prisma client
 * @param input - Page, optional parent, author, text, optional quote and source
 * @returns The new comment
 * @throws RpcError 400 for empty or too long text, or a parent on another page
 */
export async function addPageComment(
     db: Db,
     input: { pageId: string; parentId?: string | null; userId: string; content: string; quote?: string | null; blockId?: string | null; source?: CommentSource }
): Promise<WikiComment> {
     const content = input.content.trim();
     if (!content) throw badRequest('Comment is empty');
     if (content.length > MAX_COMMENT) throw badRequest('Comment is too long');
     const source = input.source ?? 'user';

     let rootId: string | null = null;
     if (input.parentId) {
          const parent = await db.wiki_comments.findUnique({ where: { id: input.parentId }, select: { id: true, page_id: true, parent_id: true } });
          if (!parent || parent.page_id !== input.pageId) throw badRequest('Parent comment belongs to another page');
          rootId = parent.parent_id ?? parent.id;
     }
     const quote = !rootId && input.quote?.trim() ? input.quote.trim().slice(0, MAX_QUOTE) : null;
     if (input.blockId && !BLOCK_ID_RE.test(input.blockId)) throw badRequest('Invalid block id');
     const blockId = !rootId && input.blockId ? input.blockId : null;

     const row = await db.$transaction(async (tx) => {
          const created = await tx.wiki_comments.create({
               data: { page_id: input.pageId, parent_id: rootId, user_id: input.userId, content, quote, block_id: blockId, source, mentions_agent: source === 'user' && mentionsAgent(content) },
               select: COMMENT_SELECT,
          });
          if (source === 'mcp' && rootId) {
               await tx.wiki_comments.updateMany({
                    where: { OR: [{ id: rootId }, { parent_id: rootId }], mentions_agent: true, agent_handled_at: null },
                    data: { agent_handled_at: new Date() },
               });
          }
          return created;
     });
     return toComment(row);
}

/**
 * Deletes a comment (a root takes its replies with it).
 *
 * @param db - Prisma client
 * @param id - Comment id
 */
export async function deletePageComment(db: Db, id: string): Promise<void> {
     await db.wiki_comments.delete({ where: { id } });
}

/**
 * Marks a thread resolved or opens it again.
 *
 * @param db - Prisma client
 * @param rootId - Root comment id
 * @param resolved - New state
 */
export async function resolvePageThread(db: Db, rootId: string, resolved: boolean): Promise<void> {
     await db.wiki_comments.update({ where: { id: rootId }, data: { resolved_at: resolved ? new Date() : null } });
}

/** A mention of the agent still waiting for an answer, with its context. */
export interface PendingAgentMention {
     comment: WikiComment;
     /** Whole thread, oldest first (includes the comment). */
     thread: WikiComment[];
     page: { id: string; title: string; board_id: string };
     board: { id: string; title: string };
     /** Place on the page the thread is pinned to; `exists: false` when the block was deleted. */
     anchor: (BlockInfo & { exists: true }) | { id: string; exists: false } | null;
}

/**
 * Mentions of the agent not answered yet, on the given boards' documentation.
 *
 * @param db - Prisma client
 * @param boardIds - Boards the caller can reach
 * @param limit - Maximum number of mentions (oldest first)
 * @returns Mentions with their threads
 */
export async function listPendingAgentMentions(db: Db, boardIds: string[], limit = 50): Promise<PendingAgentMention[]> {
     if (!boardIds.length) return [];
     const rows = await db.wiki_comments.findMany({
          where: { mentions_agent: true, agent_handled_at: null, page: { board_id: { in: boardIds } } },
          select: { ...COMMENT_SELECT, page: { select: { id: true, title: true, board_id: true, content: true, boards: { select: { id: true, title: true } } } } },
          orderBy: { created_at: 'asc' },
          take: limit,
     });
     if (!rows.length) return [];

     const rootIds = [...new Set(rows.map((r) => r.parent_id ?? r.id))];
     const threadRows = await db.wiki_comments.findMany({
          where: { OR: [{ id: { in: rootIds } }, { parent_id: { in: rootIds } }] },
          select: COMMENT_SELECT,
          orderBy: { created_at: 'asc' },
     });
     const threads = new Map<string, WikiComment[]>();
     for (const r of threadRows) {
          const root = r.parent_id ?? r.id;
          threads.set(root, [...(threads.get(root) ?? []), toComment(r)]);
     }

     return rows.map((r) => {
          const thread = threads.get(r.parent_id ?? r.id) ?? [];
          const blockId = thread[0]?.block_id ?? null;
          const block = blockId ? findBlock(r.page.content, blockId) : null;
          return {
               comment: toComment(r),
               thread,
               page: { id: r.page.id, title: r.page.title, board_id: r.page.board_id ?? '' },
               board: { id: r.page.boards?.id ?? '', title: r.page.boards?.title ?? '' },
               anchor: blockId ? (block ? { ...block, exists: true as const } : { id: blockId, exists: false as const }) : null,
          };
     });
}
