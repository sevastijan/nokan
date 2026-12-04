/**
 * Documentation tools: markdown conversion, registration and board scope.
 * Run: npm run test:mcp
 *
 * @module tests/mcp/docs
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markdownToBlocks, parseInline } from '../../src/app/lib/mcp/markdown-blocks';
import { ALL_TOOLS, SERVER_INSTRUCTIONS } from '../../src/app/lib/mcp/server';
import { NokanRepository } from '../../src/app/lib/mcp/repository';
import { McpToolError } from '../../src/app/lib/mcp/errors';
import type { Db } from '../../src/server/db/client';

test('inline markdown becomes styled runs and safe links', () => {
     assert.deepEqual(parseInline('a **b** `c` [d](https://x.pl) *e*'), [
          { type: 'text', text: 'a ', styles: {} },
          { type: 'text', text: 'b', styles: { bold: true } },
          { type: 'text', text: ' ', styles: {} },
          { type: 'text', text: 'c', styles: { code: true } },
          { type: 'text', text: ' ', styles: {} },
          { type: 'link', href: 'https://x.pl', content: [{ type: 'text', text: 'd', styles: {} }] },
          { type: 'text', text: ' ', styles: {} },
          { type: 'text', text: 'e', styles: { italic: true } },
     ]);
     assert.deepEqual(parseInline('[x](javascript:alert(1))'), [{ type: 'text', text: 'x', styles: {} }, { type: 'text', text: ')', styles: {} }]);
});

test('headings, paragraphs, lists and checklists map to BlockNote blocks', () => {
     const blocks = markdownToBlocks('# Plan\n\nPierwsza linia\ndruga linia\n\n- a\n    - a1\n- b\n\n1. raz\n2. dwa\n\n- [x] zrobione\n- [ ] do zrobienia\n\n#### Mały');
     assert.deepEqual(
          blocks.map((b) => b.type),
          ['heading', 'paragraph', 'bulletListItem', 'bulletListItem', 'numberedListItem', 'numberedListItem', 'checkListItem', 'checkListItem', 'heading']
     );
     assert.deepEqual(blocks[0].props, { level: 1 });
     assert.deepEqual(blocks[1].content, [{ type: 'text', text: 'Pierwsza linia druga linia', styles: {} }]);
     assert.equal(blocks[2].children?.[0].type, 'bulletListItem');
     assert.deepEqual(blocks[6].props, { checked: true });
     assert.deepEqual(blocks[8].props, { level: 3 });
});

test('tables, code, quotes and dividers are converted', () => {
     const blocks = markdownToBlocks('| A | B |\n| --- | --- |\n| 1 | **2** |\n\n```ts\nconst x = 1;\n```\n\n> cytat\n\n---');
     assert.deepEqual(blocks.map((b) => b.type), ['table', 'codeBlock', 'quote', 'divider']);
     const table = blocks[0].content as { headerRows: number; rows: Array<{ cells: Array<{ content: unknown[] }> }> };
     assert.equal(table.headerRows, 1);
     assert.equal(table.rows.length, 2);
     assert.deepEqual(table.rows[1].cells[1].content, [{ type: 'text', text: '2', styles: { bold: true } }]);
     assert.deepEqual(blocks[1].props, { language: 'ts' });
});

test('docs tools are registered and the instructions point agents at them', () => {
     const names = ALL_TOOLS.map((t) => t.name);
     for (const n of ['list_docs', 'create_doc', 'update_doc']) assert.ok(names.includes(n), `missing ${n}`);
     assert.match(SERVER_INSTRUCTIONS, /create_doc/);
});

/**
 * Fake Prisma client with one accessible board and pages on two boards.
 *
 * @returns Db stub and the created rows
 */
function fakeDb(): { db: Db; created: unknown[] } {
     const created: unknown[] = [];
     const pages: Record<string, { id: string; board_id: string | null }> = {
          'p-own': { id: 'p-own', board_id: 'b1' },
          'p-other': { id: 'p-other', board_id: 'b2' },
          'p-ws': { id: 'p-ws', board_id: null },
     };
     const db = {
          boards: { findMany: async () => [{ id: 'b1', title: 'Bloomity', key: 'BLO' }] },
          team_members: { findMany: async () => [] },
          wiki_pages: {
               findUnique: async ({ where }: { where: { id: string } }) => pages[where.id] ?? null,
               findFirst: async () => ({ sort_order: 4 }),
               findMany: async () => [],
               create: async ({ data }: { data: Record<string, unknown> }) => {
                    created.push(data);
                    return { id: 'new', title: data.title, board_id: data.board_id, parent_id: data.parent_id, updated_at: new Date('2026-12-04T12:00:00Z') };
               },
               update: async () => ({ id: 'p-own', title: 'T', board_id: 'b1', parent_id: null, updated_at: null }),
          },
     } as unknown as Db;
     return { db, created };
}

test('pages are created only on accessible boards, after the last sibling', async () => {
     const { db, created } = fakeDb();
     const repo = new NokanRepository(db, 'u1');
     const page = await repo.createDocPage('b1', { title: 'Plan', content: [] });
     assert.equal(page.id, 'new');
     assert.equal((created[0] as { sort_order: number }).sort_order, 5);
     await assert.rejects(repo.createDocPage('b2', { title: 'X', content: [] }), McpToolError);
     await assert.rejects(repo.createDocPage('b1', { title: 'X', content: [], parentId: 'p-other' }), McpToolError);
});

test('updates reach only pages of accessible boards, never the workspace wiki', async () => {
     const repo = new NokanRepository(fakeDb().db, 'u1');
     assert.equal((await repo.updateDocPage('p-own', { title: 'T' })).id, 'p-own');
     await assert.rejects(repo.updateDocPage('p-other', { title: 'T' }), McpToolError);
     await assert.rejects(repo.updateDocPage('p-ws', { title: 'T' }), McpToolError);
});
