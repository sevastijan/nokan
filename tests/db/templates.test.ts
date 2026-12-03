/**
 * Board templates.
 *
 * @module tests/db/templates
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, getDb } from './harness';

useTestDatabase();

test('addBoardTemplate stores columns and tasks; createBoardFromTemplate copies them into a new board with team', async () => {
     const me = await createUser({ name: 'Olga' });
     const m = await createUser();
     const tpl = await call<any>(
          'addBoardTemplate',
          {
               name: 'Scrum',
               description: 'd',
               columns: [
                    { title: 'Todo', order: 0, tasks: [{ title: 'Plan' }, { title: 'Estimate', description: 'pts' }] },
                    { title: 'Done', order: 1, tasks: [] },
               ],
          },
          me,
     );
     assert.equal(tpl.name, 'Scrum');
     assert.deepEqual(tpl.template_columns.map((c: any) => c.title), ['Todo', 'Done']);
     assert.equal(await getDb().template_tasks.count({ where: { template_id: tpl.id } }), 2);

     const board = await call<any>('createBoardFromTemplate', { title: 'Sprint 1', templateId: tpl.id, user_id: me.id, memberIds: [m.id] }, me);
     assert.equal(board.title, 'Sprint 1');
     assert.equal(board.ownerName, 'Olga');
     assert.deepEqual(board.columns.map((c: any) => c.title), ['Todo', 'Done']);
     const tasks = await getDb().tasks.findMany({ where: { board_id: board.id }, orderBy: { sort_order: 'asc' } });
     assert.deepEqual(tasks.map((t) => t.title), ['Plan', 'Estimate']);
     assert.equal(tasks[1].description, 'pts');
     assert.ok(tasks.every((t) => t.column_id === board.columns[0].id));
     const team = await getDb().teams.findFirst({ where: { board_id: board.id }, include: { team_members: true } });
     assert.equal(team?.name, 'Sprint 1');
     assert.deepEqual(team?.team_members.map((x) => x.user_id).sort(), [me.id, m.id].sort());
});

test('createBoardFromTemplate: unknown template 404, empty template 400, not for somebody else', async () => {
     const me = await createUser();
     const other = await createUser();
     await expectStatus(call('createBoardFromTemplate', { title: 'X', templateId: '00000000-0000-0000-0000-000000000000', user_id: me.id }, me), 404);
     const empty = await getDb().board_templates.create({ data: { name: 'Empty' } });
     await expectStatus(call('createBoardFromTemplate', { title: 'X', templateId: empty.id, user_id: me.id }, me), 400);
     await expectStatus(call('createBoardFromTemplate', { title: 'X', templateId: empty.id, user_id: other.id }, me), 403);
     assert.equal(await getDb().boards.count(), 0);
});

test('getBoardTemplates lists built-in first; deleteBoardTemplate keeps built-in ones', async () => {
     const me = await createUser();
     const builtIn = await getDb().board_templates.create({ data: { name: 'Kanban', is_custom: false, template_columns: { create: [{ title: 'Todo', order: 0 }] } } });
     const custom = await getDb().board_templates.create({ data: { name: 'Alpha', is_custom: true } });
     const list = await call<any[]>('getBoardTemplates', undefined, me);
     assert.deepEqual(list.map((t) => t.name), ['Kanban', 'Alpha']);
     assert.deepEqual(list[0].template_columns.map((c: any) => c.title), ['Todo']);
     await expectStatus(call('deleteBoardTemplate', builtIn.id, me), 403);
     assert.equal(await call('deleteBoardTemplate', custom.id, me), null);
     assert.equal(await getDb().board_templates.count(), 1);
});
