/**
 * Documentation tools: board documentation pages (the board's "Dokumentacja"
 * tab). Agents publish plans, reports and other write-ups here in markdown and
 * share the page URL.
 *
 * @module lib/mcp/tools/docs
 */

import { getAppUrl } from '@/app/lib/oauth/config';
import { markdownToBlocks } from '../markdown-blocks';
import type { DocPageSummary } from '../repository';
import type { WikiComment } from '@/app/types/wikiTypes';
import type { PendingAgentMention } from '@/server/services/wikiComments';
import { AGENT_IDS, AGENTS, DEFAULT_AGENT, agentHandle, findAgent, type AgentId } from '@/lib/agent-mention';
import { findBlock } from '@/lib/blocknote-text';
import { DOC_COMMENT_PREFIX, describe, num, oneOf, optional, str, uuid } from '../schema';
import { defineTool, McpToolError, type McpContext } from '../tool';

/** Longest markdown accepted for one page. */
const MAX_MARKDOWN = 200_000;

/**
 * Public URL of a board documentation page.
 *
 * @param page - Page summary
 * @returns Absolute URL opening the page in Nokan
 */
export function docPageUrl(page: Pick<DocPageSummary, 'id' | 'board_id'>): string {
     return `${getAppUrl()}/board/${page.board_id}/docs/${page.id}`;
}

/** list_tasks query value that lists waiting @Midas mentions instead of tasks ("doc-mentions:calliope" for another agent). */
export const DOC_MENTIONS_QUERY = 'doc-mentions';

/** Agents as text for tool descriptions: "@Midas (midas), @Calliope (calliope)". */
const AGENT_LIST = AGENTS.map((a) => `@${a.name} (${a.id})`).join(', ');

/**
 * Optional `agent` argument shared by the mention tools.
 *
 * @returns Field accepting an agent id
 */
export function agentArg() {
     return optional(describe(oneOf(AGENT_IDS), `Agent, w którego imieniu działasz: ${AGENT_LIST}. Domyślnie ${DEFAULT_AGENT}.`));
}

/**
 * Reads a list_tasks query asking for waiting mentions.
 *
 * @param query - list_tasks query
 * @returns The agent whose mentions are asked for, or null when the query is not a mentions query
 * @throws McpToolError for an unknown agent after "doc-mentions:"
 * @example docMentionsAgent('doc-mentions') // 'midas'
 * @example docMentionsAgent('doc-mentions:Calliope') // 'calliope'
 */
export function docMentionsAgent(query: string | undefined): AgentId | null {
     const q = query?.trim().toLowerCase();
     if (!q || (q !== DOC_MENTIONS_QUERY && !q.startsWith(`${DOC_MENTIONS_QUERY}:`))) return null;
     const name = q.slice(DOC_MENTIONS_QUERY.length + 1);
     if (!name) return DEFAULT_AGENT;
     const agent = findAgent(name);
     if (!agent) throw new McpToolError(`Nieznany agent „${name}”. Dostępni: ${AGENT_LIST}.`);
     return agent;
}

/**
 * URL opening a page with a comment highlighted in its comments panel.
 *
 * @param page - Page summary
 * @param commentId - Comment id
 * @returns Absolute URL
 */
export function docCommentUrl(page: Pick<DocPageSummary, 'id' | 'board_id'>, commentId: string): string {
     return `${docPageUrl(page)}?comment=${commentId}`;
}

/**
 * One comment as a text line.
 *
 * @param c - Comment
 * @returns "- author (time, agent): text"
 */
function commentLine(c: WikiComment): string {
     const when = c.created_at.slice(0, 16).replace('T', ' ');
     return `- ${c.author.name} (${when}${c.source === 'mcp' ? ', agent' : ''}): ${c.content.replace(/\s+/g, ' ')}`;
}

/**
 * Waiting mentions as text and data, the same for list_tasks and list_doc_mentions.
 *
 * @param mentions - Mentions from the repository
 * @param agent - Agent whose queue this is
 * @returns Tool result
 */
export function mentionsResult(mentions: PendingAgentMention[], agent: AgentId = DEFAULT_AGENT): { text: string; data: { items: Record<string, unknown>[] } } {
     const handle = agentHandle(agent);
     const agentHint = agent === DEFAULT_AGENT ? '' : `, agent: "${agent}"`;
     const items = mentions.map((m) => ({
          kind: 'doc_mention',
          agent,
          comment_id: m.comment.id,
          reply_task_id: `${DOC_COMMENT_PREFIX}${m.comment.id}`,
          author: m.comment.author.name,
          content: m.comment.content,
          quote: m.thread[0]?.quote ?? null,
          anchor: m.anchor,
          created_at: m.comment.created_at,
          board: m.board,
          page: { id: m.page.id, title: m.page.title, url: docPageUrl(m.page) },
          url: docCommentUrl(m.page, m.comment.id),
          thread: m.thread.map((c) => ({ id: c.id, author: c.author.name, source: c.source, agent: c.agent, content: c.content, created_at: c.created_at })),
     }));
     if (!items.length) return { text: `Brak nieobsłużonych wzmianek ${handle} w dokumentacji.`, data: { items } };
     const blocks = mentions.map((m, i) => {
          const quote = m.thread[0]?.quote ? `\n  Cytat ze strony: „${m.thread[0].quote}”` : '';
          const anchor = !m.anchor ? '\n  Dotyczy: całej strony' : m.anchor.exists ? `\n  Dotyczy elementu (${m.anchor.type}, blok ${m.anchor.id}): „${m.anchor.text}”` : `\n  Dotyczy elementu, który usunięto ze strony (blok ${m.anchor.id})`;
          return [
               `${i + 1}. ${m.board.title} / ${m.page.title}: ${items[i].url}${anchor}${quote}`,
               ...m.thread.map((c) => `  ${commentLine(c)}${c.id === m.comment.id ? '  <- wzmianka' : ''}`),
               `  Odpowiedz: add_comment z task_id "${items[i].reply_task_id}"${agentHint} (albo reply_doc_comment).`,
          ].join('\n');
     });
     return { text: `${items.length} nieobsłużonych wzmianek ${handle} w dokumentacji:\n${blocks.join('\n')}`, data: { items } };
}

/**
 * Replies in a documentation comment's thread, the same for add_comment and reply_doc_comment.
 *
 * @param ctx - Tool context
 * @param commentId - Comment to answer
 * @param content - Reply text
 * @param agent - Agent answering (default: Midas)
 * @returns Tool result
 */
export async function replyResult(ctx: McpContext, commentId: string, content: string, agent: AgentId = DEFAULT_AGENT): Promise<{ text: string; data: Record<string, unknown> }> {
     const { comment, page } = await ctx.repo.replyToDocComment(commentId, content, agent);
     const url = docCommentUrl(page, comment.id);
     return { text: `Odpowiedziano w wątku komentarza na stronie „${page.title}”: ${url}`, data: { id: comment.id, url, page: { ...page, url: docPageUrl(page) } } };
}

/** Pages of a board's documentation. */
export const listDocs = defineTool({
     name: 'list_docs',
     title: 'Dokumentacja tablicy',
     description: 'Lista stron dokumentacji tablicy (tytuł, id, strona nadrzędna, URL). Sprawdź przed create_doc, żeby nie tworzyć duplikatu.',
     kind: 'read',
     input: { board_id: uuid() },
     run: async ({ board_id }, ctx) => {
          const pages = (await ctx.repo.listDocPages(board_id)).map((p) => ({ ...p, url: docPageUrl(p) }));
          const text = pages.length ? pages.map((p) => `- ${p.title} (id: ${p.id}${p.parent_id ? `, w: ${p.parent_id}` : ''}) ${p.url}`).join('\n') : 'Brak stron dokumentacji.';
          return { text, data: { items: pages } };
     },
});

/** New documentation page from markdown. */
export const createDoc = defineTool({
     name: 'create_doc',
     title: 'Nowa strona dokumentacji',
     description:
          'Tworzy stronę w dokumentacji tablicy z treści w markdownie (nagłówki, listy, checklisty, tabele, kod, cytaty, linki, obrazy z URL). Używaj do planów wdrożenia, raportów i innych opracowań; zwraca URL strony do wysłania ludziom i do agent_output_url.',
     kind: 'write',
     input: {
          board_id: uuid(),
          title: describe(str({ max: 200 }), 'Tytuł strony.'),
          markdown: describe(str({ max: MAX_MARKDOWN }), 'Treść strony w markdownie.'),
          parent_id: optional(describe(uuid(), 'Strona nadrzędna (z list_docs), gdy nowa strona ma być podstroną.')),
     },
     run: async ({ board_id, title, markdown, parent_id }, ctx) => {
          const page = await ctx.repo.createDocPage(board_id, { title, content: markdownToBlocks(markdown), parentId: parent_id });
          const url = docPageUrl(page);
          return { text: `Utworzono stronę „${page.title}”: ${url}`, data: { page: { ...page, url } } };
     },
});

/** Replace a documentation page's title and/or content. */
export const updateDoc = defineTool({
     name: 'update_doc',
     title: 'Zmiana strony dokumentacji',
     description: 'Zmienia tytuł i/lub zastępuje całą treść strony dokumentacji nową treścią w markdownie. Podaj pełną treść: poprzednia zostaje nadpisana.',
     kind: 'write',
     input: {
          page_id: uuid(),
          title: optional(describe(str({ max: 200 }), 'Nowy tytuł.')),
          markdown: optional(describe(str({ max: MAX_MARKDOWN }), 'Nowa pełna treść w markdownie.')),
     },
     run: async ({ page_id, title, markdown }, ctx) => {
          if (title === undefined && markdown === undefined) return { text: 'Nic do zmiany: podaj title albo markdown.' };
          const page = await ctx.repo.updateDocPage(page_id, { title, content: markdown === undefined ? undefined : markdownToBlocks(markdown) });
          const url = docPageUrl(page);
          return { text: `Zaktualizowano stronę „${page.title}”: ${url}`, data: { page: { ...page, url } } };
     },
});

/** Comments of a documentation page. */
export const listDocComments = defineTool({
     name: 'list_doc_comments',
     title: 'Komentarze strony dokumentacji',
     description: 'Komentarze do strony dokumentacji (wątki z odpowiedziami, cytowane fragmenty, kto napisał). Przeczytaj przed zmianą strony, żeby uwzględnić uwagi.',
     kind: 'read',
     input: { page_id: uuid() },
     run: async ({ page_id }, ctx) => {
          const { page, comments, content } = await ctx.repo.listDocComments(page_id);
          const place = (blockId: string | null) => {
               if (!blockId) return ', cała strona';
               const block = findBlock(content, blockId, 120);
               return block ? `, element (${block.type}): „${block.text}”` : `, element usunięty (blok ${blockId})`;
          };
          const roots = comments.filter((c) => !c.parent_id);
          const text = roots.length
               ? roots
                      .map((r) => {
                           const head = `Wątek ${r.id}${r.resolved_at ? ' (rozwiązany)' : ''}${place(r.block_id)}${r.quote ? `, cytat: „${r.quote}”` : ''}`;
                           return [head, ...comments.filter((c) => c.id === r.id || c.parent_id === r.id).map((c) => `  ${commentLine(c)}`)].join('\n');
                      })
                      .join('\n')
               : 'Brak komentarzy.';
          return { text: `Strona „${page.title}” (${docPageUrl(page)}):\n${text}`, data: { page: { ...page, url: docPageUrl(page) }, comments } };
     },
});

/** Mentions of an agent waiting for its answer. */
export const listDocMentions = defineTool({
     name: 'list_doc_mentions',
     title: 'Wzmianki agenta w dokumentacji',
     description: `Komentarze w dokumentacji tablic, w których ktoś oznaczył agenta, a ten agent jeszcze nie odpowiedział; z całym wątkiem i linkiem. Każdy agent ma własną kolejkę: ${AGENT_LIST}; domyślnie ${agentHandle(DEFAULT_AGENT)}. To samo zwraca list_tasks z query "${DOC_MENTIONS_QUERY}" (albo "${DOC_MENTIONS_QUERY}:<agent>").`,
     kind: 'read',
     input: {
          board_id: optional(uuid()),
          limit: optional(describe(num({ min: 1, max: 200, int: true }), 'Maksymalna liczba wzmianek (domyślnie 50).')),
          agent: agentArg(),
     },
     run: async ({ board_id, limit, agent }, ctx) => mentionsResult(await ctx.repo.listDocMentions(board_id, limit ?? 50, agent ?? DEFAULT_AGENT), agent ?? DEFAULT_AGENT),
});

/** Answer in a documentation comment's thread. */
export const replyDocComment = defineTool({
     name: 'reply_doc_comment',
     title: 'Odpowiedź na komentarz w dokumentacji',
     description: `Odpowiada w wątku komentarza w dokumentacji jako agent (domyślnie ${agentHandle(DEFAULT_AGENT)}, parametr agent) i zamyka wzmianki tego agenta w wątku; wzmianki innych agentów czekają dalej. To samo robi add_comment z task_id "${DOC_COMMENT_PREFIX}<id komentarza>".`,
     kind: 'write',
     input: { comment_id: uuid(), content: describe(str({ max: 10_000 }), 'Treść odpowiedzi (markdown).'), agent: agentArg() },
     run: async ({ comment_id, content, agent }, ctx) => replyResult(ctx, comment_id, content, agent ?? DEFAULT_AGENT),
});
