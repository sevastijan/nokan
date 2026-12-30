/**
 * Documentation list: tree, search, recent pages, headings.
 *
 * @module tests/ui/docs-tree
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDocTree, docAncestors, docHeadings, docPath, findDocs, recentDocs } from '@/lib/docs-tree';

const page = (id: string, fields: object = {}) => ({ id, title: id, sort_order: 0, parent_id: null, updated_at: '2026-12-01T00:00:00Z', ...fields }) as any;
const PAGES = [page('b', { sort_order: 1 }), page('a', { title: 'Żółty plan', updated_at: '2026-12-30T00:00:00Z' }), page('a1', { parent_id: 'a' }), page('a11', { parent_id: 'a1' }), page('lost', { parent_id: 'gone', sort_order: 2 })];

test('tree: order, nesting, orphans at the top', () => {
     const tree = buildDocTree(PAGES);
     assert.deepEqual(tree.map((p) => p.id), ['a', 'b', 'lost']);
     assert.deepEqual(tree[0].children?.[0].children?.map((p) => p.id), ['a11']);
     assert.deepEqual(docAncestors(PAGES, PAGES[3]).map((p) => p.id), ['a', 'a1']);
});

test('search and recent: without Polish marks, newest first', () => {
     assert.deepEqual(findDocs(PAGES, 'zolty').map((p) => p.id), ['a']);
     assert.equal(recentDocs(PAGES, 2)[0].id, 'a');
     assert.equal(docPath({ id: 'x', board_id: 'q' }), '/board/q/docs/x');
     assert.equal(docPath({ id: 'x', board_id: null }), '/docs/x');
});

test('headings: only blocks with text', () => {
     const content = [{ id: '1', type: 'heading', props: { level: 2 }, content: [{ type: 'text', text: 'W ' }, { type: 'link', content: [{ type: 'text', text: 'skrócie' }] }] }, { id: '2', type: 'heading', content: [] }, { id: '3', type: 'paragraph', content: 'x' }];
     assert.deepEqual(docHeadings(content), [{ id: '1', level: 2, text: 'W skrócie' }]);
     assert.deepEqual(docHeadings(null), []);
});
