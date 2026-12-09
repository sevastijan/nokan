/**
 * Comments on documentation pages, shared by the UI procedures and the MCP
 * server. Callers check access to the page first; this module only reads and
 * writes comments.
 *
 * Threads are one level deep: a reply to a reply joins the root's thread. A
 * human comment that tags agents (`@Midas`, `@Calliope`) lists them in
 * `mentioned_agents`; when an agent writes in the thread (source "mcp"), the
 * mentions of that agent waiting there are marked handled (`handled_agents`).
 * Mentions of other agents keep waiting. `mentions_agent` / `agent_handled_at`
 * summarize: any agent tagged / every tagged agent answered.
 *
 * @module server/services/wikiComments
 */

import type { Db } from '@/server/db/client';
import type { WikiComment } from '@/app/types/wikiTypes';
import { DEFAULT_AGENT, mentionedAgents, type AgentId } from '@/lib/agent-mention';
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
     mentioned_agents: true,
     handled_agents: true,
     agent: true,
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
     mentioned_agents: string[];
     handled_agents: string[];
     agent: string | null;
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
          mentioned_agents: row.mentioned_agents,
          handled_agents: row.handled_agents,
          agent: row.source === 'mcp' ? (row.agent ?? DEFAULT_AGENT) : null,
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
 * An agent comment (source "mcp") marks that agent's waiting mentions in the
 * thread handled; mentions of other agents keep waiting.
 *
 * @param db - Prisma client
 * @param input - Page, optional parent, author, text, optional quote, source and (for "mcp") the agent writing
 * @returns The new comment
 * @throws RpcError 400 for empty or too long text, or a parent on another page
 */
export async function addPageComment(
     db: Db,
     input: { pageId: string; parentId?: string | null; userId: string; content: string; quote?: string | null; blockId?: string | null; source?: CommentSource; agent?: AgentId }
): Promise<WikiComment> {
     const content = input.content.trim();
     if (!content) throw badRequest('Comment is empty');
     if (content.length > MAX_COMMENT) throw badRequest('Comment is too long');
     const source = input.source ?? 'user';
     const agent = source === 'mcp' ? (input.agent ?? DEFAULT_AGENT) : null;
     const mentioned = source === 'user' ? mentionedAgents(content) : [];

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
               data: { page_id: input.pageId, parent_id: rootId, user_id: input.userId, content, quote, block_id: blockId, source, agent, mentioned_agents: mentioned, mentions_agent: mentioned.length > 0 },
               select: COMMENT_SELECT,
          });
          if (agent && rootId) {
               // Adds the agent to handled_agents; the summary flag is set once every tagged agent has answered.
               await tx.$executeRaw`
                    UPDATE public.wiki_comments
                       SET handled_agents = array_append(handled_agents, ${agent}::text),
                           agent_handled_at = CASE WHEN mentioned_agents <@ array_append(handled_agents, ${agent}::text) THEN now() ELSE agent_handled_at END
                     WHERE (id = ${rootId}::uuid OR parent_id = ${rootId}::uuid)
                       AND ${agent}::text = ANY(mentioned_agents)
                       AND NOT (${agent}::text = ANY(handled_agents))`;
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

/** A mention of an agent still waiting for that agent's answer, with its context. */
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
 * Mentions of one agent not answered by it yet, on the given boards' documentation.
 *
 * @param db - Prisma client
 * @param boardIds - Boards the caller can reach
 * @param limit - Maximum number of mentions (oldest first)
 * @param agent - Agent whose queue to read (default: Midas)
 * @returns Mentions with their threads
 */
export async function listPendingAgentMentions(db: Db, boardIds: string[], limit = 50, agent: AgentId = DEFAULT_AGENT): Promise<PendingAgentMention[]> {
     if (!boardIds.length) return [];
     const rows = await db.wiki_comments.findMany({
          where: {
               mentions_agent: true,
               agent_handled_at: null,
               mentioned_agents: { has: agent },
               NOT: { handled_agents: { has: agent } },
               page: { board_id: { in: boardIds } },
          },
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
