/**
 * Workspace and board wikis.
 *
 * @module tests/db/wiki
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, createBoard, getDb } from './harness';

useTestDatabase();

test('workspace wiki: create appends, children ordered, update records editor, reorder, delete cascades', async () => {
     const me = await createUser();
     const a = await call<any>('createWikiPage', { title: 'A' }, me);
     const b = await call<any>('createWikiPage', { title: 'B', icon: 'x' }, me);
     const child = await call<any>('createWikiPage', { title: 'A1', parent_id: a.id }, me);
     assert.deepEqual([a.sort_order, b.sort_order, child.sort_order], [0, 1, 0]);
     assert.equal(a.created_by, me.id);

     const list = await call<any[]>('getWikiPages', undefined, me);
     assert.deepEqual(list.map((p) => p.title), ['A', 'A1', 'B']);
     assert.equal(list[0].content, undefined);

     const upd = await call<any>('updateWikiPage', { id: a.id, data: { title: 'A!', content: { type: 'doc' }, created_by: 'hack' } }, me);
     assert.equal(upd.title, 'A!');
     assert.equal(upd.updated_by, me.id);
     assert.equal(upd.created_by, me.id);
     assert.deepEqual((await call<any>('getWikiPageById', a.id, me)).content, { type: 'doc' });

     await call('reorderWikiPages', { pages: [{ id: b.id, parent_id: null, sort_order: 0 }, { id: a.id, parent_id: null, sort_order: 1 }] }, me);
     assert.deepEqual((await call<any[]>('getWikiPages', undefined, me)).filter((p) => !p.parent_id).map((p) => p.title), ['B', 'A!']);

     assert.equal(await call('deleteWikiPage', a.id, me), null);
     assert.equal(await getDb().wiki_pages.count(), 1);
});

test('board wiki: separate from workspace wiki, needs board access', async () => {
     const owner = await createUser();
     const stranger = await createUser();
     const board = await createBoard(owner);
     await call('createWikiPage', { title: 'Global' }, owner);
     const p = await call<any>('createWikiBoardPage', { title: 'Board page', board_id: board.id }, owner);
     assert.equal(p.board_id, board.id);
     assert.equal(p.sort_order, 0);
     assert.deepEqual((await call<any[]>('getWikiBoardPages', board.id, owner)).map((x) => x.title), ['Board page']);
     assert.deepEqual((await call<any[]>('getWikiPages', undefined, owner)).map((x) => x.title), ['Global']);

     // All wikis at once: a stranger sees neither the board's pages nor the workspace ones
     assert.deepEqual((await call<any[]>('getAllWikiPages', undefined, stranger)).map((x) => x.title), []);
     assert.ok((await call<any[]>('getAllWikiPages', undefined, owner)).some((x) => x.title === 'Board page'));
     await expectStatus(call('getWikiBoardPages', board.id, stranger), 404);
     await expectStatus(call('getWikiPageById', p.id, stranger), 404);
     await expectStatus(call('updateWikiPage', { id: p.id, data: { title: 'x' } }, stranger), 404);
     await expectStatus(call('createWikiPage', { title: 'sneaky', parent_id: p.id }, stranger), 404);
});
