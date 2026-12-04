/**
 * Tests of block lookup in stored BlockNote documents.
 * Run: npm run test:ui
 *
 * @module tests/ui/blocknote-text
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findBlock } from '../../src/lib/blocknote-text';

const doc = [
     { id: 'a', type: 'paragraph', content: [{ type: 'text', text: '  Hello   world ' }], children: [{ id: 'b', type: 'checkListItem', content: [{ type: 'text', text: 'Child' }] }] },
     { id: 't', type: 'table', content: { type: 'tableContent', rows: [{ cells: [[{ type: 'text', text: 'A' }], [{ type: 'text', text: 'B' }]] }, { cells: [[{ type: 'text', text: 'C' }], []] }] } },
];

test('finds blocks at any depth with normalized text', () => {
     assert.deepEqual(findBlock(doc, 'a'), { id: 'a', type: 'paragraph', text: 'Hello world' });
     assert.equal(findBlock(doc, 'b')?.text, 'Child');
     assert.equal(findBlock(doc, 't')?.text, 'A | B / C |');
     assert.equal(findBlock(doc, 'missing'), null);
     assert.equal(findBlock(null, 'a'), null);
     assert.equal(findBlock([{ id: 'x', content: [{ type: 'text', text: 'y'.repeat(400) }] }], 'x', 10)?.text, `${'y'.repeat(10)}…`);
});
