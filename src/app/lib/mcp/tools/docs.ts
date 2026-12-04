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
import { describe, optional, str, uuid } from '../schema';
import { defineTool } from '../tool';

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
