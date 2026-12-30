/**
 * Tree of documentation pages: nesting, search, recent pages and the table of contents.
 *
 * @module lib/docs-tree
 */
import type { WikiPage } from '@/app/types/wikiTypes';
import { foldText } from './search';

/** Heading of an open page. */
export interface DocHeading {
     id: string;
     text: string;
     level: number;
}

/**
 * @param page - Page.
 * @returns Address of the page: under its board, or in the shared documentation.
 */
export function docPath(page: Pick<WikiPage, 'id' | 'board_id'>): string {
     return page.board_id ? `/board/${page.board_id}/docs/${page.id}` : `/docs/${page.id}`;
}

/**
 * Nests pages under their parents; a page whose parent is not on the list becomes a root.
 *
 * @param pages - Flat list.
 * @returns Roots with children, in their saved order.
 */
export function buildDocTree(pages: WikiPage[]): WikiPage[] {
     const nodes = new Map(pages.map((page) => [page.id, { ...page, children: [] as WikiPage[] }]));
     const roots: WikiPage[] = [];
     for (const node of nodes.values()) {
          const parent = node.parent_id ? nodes.get(node.parent_id) : undefined;
          (parent?.children ?? roots).push(node);
     }
     const byOrder = (a: WikiPage, b: WikiPage) => a.sort_order - b.sort_order;
     nodes.forEach((node) => node.children.sort(byOrder));
     return roots.sort(byOrder);
}

/**
 * @param pages - Flat list.
 * @param query - Typed text; every word must be in the title.
 * @returns Matching pages, the most recently changed first.
 */
export function findDocs(pages: WikiPage[], query: string): WikiPage[] {
     const words = foldText(query).split(/\s+/).filter(Boolean);
     return recentDocs(pages.filter((page) => words.every((word) => foldText(page.title).includes(word))), pages.length);
}

/**
 * @param pages - Flat list.
 * @param limit - How many.
 * @returns Pages changed most recently.
 */
export function recentDocs(pages: WikiPage[], limit = 5): WikiPage[] {
     const changed = (page: WikiPage) => page.updated_at ?? page.created_at ?? '';
     return [...pages].sort((a, b) => changed(b).localeCompare(changed(a))).slice(0, limit);
}

/**
 * Pages above the given one, from the top.
 *
 * @param pages - Flat list.
 * @param page - Open page.
 * @returns Ancestors; stops at a missing parent.
 */
export function docAncestors(pages: WikiPage[], page: Pick<WikiPage, 'id' | 'parent_id'>): WikiPage[] {
     const byId = new Map(pages.map((p) => [p.id, p]));
     const chain: WikiPage[] = [];
     let parent = page.parent_id ? byId.get(page.parent_id) : undefined;
     while (parent && !chain.includes(parent)) {
          chain.unshift(parent);
          parent = parent.parent_id ? byId.get(parent.parent_id) : undefined;
     }
     return chain;
}

/**
 * Reads headings from the saved content of the editor.
 *
 * @param content - Array of blocks; anything else gives no headings.
 * @returns Non-empty headings in order.
 */
export function docHeadings(content: unknown): DocHeading[] {
     if (!Array.isArray(content)) return [];
     return content
          .filter((block) => block?.type === 'heading')
          .map((block) => ({ id: String(block.id ?? ''), level: Number(block.props?.level ?? 1), text: textOf(block.content) }))
          .filter((heading) => heading.id && heading.text);
}

/** Plain text of inline content, also inside links. */
function textOf(content: unknown): string {
     if (typeof content === 'string') return content;
     if (!Array.isArray(content)) return '';
     return content.map((part) => (typeof part?.text === 'string' ? part.text : textOf(part?.content))).join('').trim();
}
