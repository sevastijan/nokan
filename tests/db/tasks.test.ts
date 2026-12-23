/**
 * Columns and tasks: CRUD, details, calendar dates, subtasks, type changes,
 * history snapshots and access control.
 * Behaviour follows the old RTK Query endpoints in store/endpoints/{column,task}Endpoints.ts.
 *
 * @module tests/db/tasks
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, createBoard, createTask, getDb } from './harness';

useTestDatabase();

test('addColumn, updateColumnTitle, updateColumnOrder, removeColumn (with its tasks)', async () => {
     const owner = await createUser();
     const b = await createBoard(owner);
     const col = await call<any>('addColumn', { board_id: b.id, title: 'Review', order: 5 }, owner);
     assert.deepEqual({ ...col, id: undefined }, { id: undefined, boardId: b.id, title: 'Review', order: 5, tasks: [] });
     assert.deepEqual(await call('updateColumnTitle', { columnId: col.id, title: 'QA' }, owner), { id: col.id, title: 'QA' });
     assert.deepEqual(await call('updateColumnOrder', { columnId: col.id, order: 1 }, owner), { id: col.id, order: 1 });
     const stored = await getDb().columns.findUnique({ where: { id: col.id } });
     assert.equal(stored?.title, 'QA');
     assert.equal(stored?.order, 1);
     await createTask(b.id, col.id);
     assert.deepEqual(await call('removeColumn', { columnId: col.id }, owner), { id: col.id });
     assert.equal(await getDb().columns.count({ where: { id: col.id } }), 0);
     assert.equal(await getDb().tasks.count(), 0);
});

test('columns: strangers get 404', async () => {
     const owner = await createUser();
     const stranger = await createUser();
     const b = await createBoard(owner);
     await expectStatus(call('addColumn', { board_id: b.id, title: 'X', order: 0 }, stranger), 404);
     await expectStatus(call('updateColumnTitle', { columnId: b.columnIds[0], title: 'X' }, stranger), 404);
     await expectStatus(call('updateColumnOrder', { columnId: b.columnIds[0], order: 3 }, stranger), 404);
     await expectStatus(call('removeColumn', { columnId: b.columnIds[0] }, stranger), 404);
     await expectStatus(call('removeColumn', { columnId: '00000000-0000-0000-0000-000000000000' }, owner), 404);
});

test('addTask inserts at order 0, not completed, with dates as YYYY-MM-DD', async () => {
     const owner = await createUser();
     const b = await createBoard(owner);
     await getDb().priorities.create({ data: { id: 'high', label: 'High', color: '#f00' } });
     const t = await call<any>(
          'addTask',
          { title: 'New', column_id: b.columnIds[0], board_id: b.id, description: 'd', priority: 'high', user_id: owner.id, created_by: owner.id, due_date: '2026-12-24', completed: true, sort_order: 9, bogus: 'x' },
          owner,
     );
     assert.equal(t.title, 'New');
     assert.equal(t.order, 0);
     assert.equal(t.completed, false);
     assert.equal(t.due_date, '2026-12-24');
     assert.equal(t.user_id, owner.id);
     const row = await getDb().tasks.findUnique({ where: { id: t.id } });
     assert.equal(row?.priority, 'high');
     assert.equal(row?.created_by, owner.id);
});

test('addTask takes the board from the column; strangers get 404', async () => {
     const owner = await createUser();
     const stranger = await createUser();
     const b = await createBoard(owner);
     const t = await call<any>('addTask', { title: 'NoBoard', column_id: b.columnIds[0] }, owner);
     assert.equal(t.board_id, b.id);
     await expectStatus(call('addTask', { title: 'X', column_id: b.columnIds[0] }, stranger), 404);
});

test('addStarterTask copies a template task', async () => {
     const owner = await createUser();
     const b = await createBoard(owner);
     const tpl = await getDb().board_templates.create({ data: { name: 'T' } });
     const tt = await getDb().template_tasks.create({ data: { template_id: tpl.id, title: 'Starter', description: 'from template' } });
     const t = await call<any>('addStarterTask', { templateTaskId: tt.id, boardId: b.id, columnId: b.columnIds[0], order: 3 }, owner);
     assert.equal(t.title, 'Starter');
     assert.equal(t.description, 'from template');
     assert.equal(t.order, 3);
     await expectStatus(call('addStarterTask', { templateTaskId: '00000000-0000-0000-0000-000000000000', boardId: b.id, columnId: b.columnIds[0], order: 0 }, owner), 404);
});

test('getTaskById returns creator, priority, attachments, comments with authors and collaborators', async () => {
     const owner = await createUser({ name: 'Olga', role: 'OWNER' });
     const helper = await createUser({ name: 'Hela' });
     const b = await createBoard(owner, { members: [helper] });
     const prio = await getDb().priorities.create({ data: { id: 'p-high', label: 'High', color: '#f00' } });
     const id = await createTask(b.id, b.columnIds[0], { title: 'Detail', created_by: owner.id, priority: prio.id, start_date: new Date('2026-12-01'), recurrence_type: 'weird', type: 'bug', bug_url: 'https://x' });
     await getDb().tasks.update({ where: { id }, data: { priority_ref: { connect: { id: prio.id } } } });
     await getDb().task_attachments.create({ data: { task_id: id, file_name: 'a.png', file_path: 'x/a.png', file_size: 10, mime_type: 'image/png', uploaded_by: owner.id } });
     await getDb().task_comments.create({ data: { task_id: id, user_id: helper.id, content: 'hi' } });
     await getDb().task_comments.create({ data: { task_id: id, content: 'from api', source: 'api', author_email: 'bot@x.io' } });
     await getDb().task_collaborators.create({ data: { task_id: id, user_id: helper.id } });

     const t = await call<any>('getTaskById', { taskId: id }, helper);
     assert.equal(t.title, 'Detail');
     assert.equal(t.creator.name, 'Olga');
     assert.equal(t.creator.role, 'OWNER');
     assert.deepEqual(t.priority_info, { id: 'p-high', label: 'High', color: '#f00' });
     assert.equal(t.start_date, '2026-12-01');
     assert.equal(t.recurrence_type, null);
     assert.equal(t.type, 'bug');
     assert.equal(t.bug_url, 'https://x');
     assert.equal(t.attachments.length, 1);
     assert.equal(t.attachments[0].file_size, 10);
     const byContent = Object.fromEntries(t.comments.map((c: any) => [c.content, c]));
     assert.equal(byContent.hi.author.name, 'Hela');
     assert.equal(byContent['from api'].author.id, 'api');
     assert.equal(byContent['from api'].author.email, 'bot@x.io');
     assert.deepEqual(t.collaborators.map((c: any) => c.id), [helper.id]);
});

test('getTaskById: strangers get 404', async () => {
     const owner = await createUser();
     const stranger = await createUser();
     const b = await createBoard(owner);
     const id = await createTask(b.id, b.columnIds[0]);
     await expectStatus(call('getTaskById', { taskId: id }, stranger), 404);
});

test('getTasksWithDates lists only dated tasks with assignee', async () => {
     const owner = await createUser({ name: 'Olga' });
     const b = await createBoard(owner);
     await createTask(b.id, b.columnIds[0], { title: 'due', due_date: new Date('2026-12-10'), user_id: owner.id });
     await createTask(b.id, b.columnIds[0], { title: 'range', start_date: new Date('2026-12-01'), end_date: new Date('2026-12-05') });
     await createTask(b.id, b.columnIds[0], { title: 'none' });
     const list = await call<any[]>('getTasksWithDates', b.id, owner);
     assert.deepEqual(list.map((t) => t.title).sort(), ['due', 'range']);
     const due = list.find((t) => t.title === 'due');
     assert.equal(due.due_date, '2026-12-10');
     assert.equal(due.assignee.name, 'Olga');
     const range = list.find((t) => t.title === 'range');
     assert.equal(range.end_date, '2026-12-05');
     assert.equal(range.assignee, undefined);
});

test('getUserTasks: tasks the user collaborates on, soonest due first', async () => {
     const me = await createUser();
     const boss = await createUser();
     const b = await createBoard(boss, { title: 'Work', members: [me] });
     const assign = async (taskId: string, userId = me.id) => getDb().task_collaborators.create({ data: { task_id: taskId, user_id: userId } });
     await assign(await createTask(b.id, b.columnIds[0], { title: 'late', created_by: boss.id, due_date: new Date('2026-12-30') }));
     await assign(await createTask(b.id, b.columnIds[0], { title: 'soon', created_by: boss.id, due_date: new Date('2026-12-05') }));
     await assign(await createTask(b.id, b.columnIds[0], { title: 'nodate', created_by: boss.id }));
     // Created by me and assigned to me in the task view: still mine
     await assign(await createTask(b.id, b.columnIds[0], { title: 'self', user_id: me.id, created_by: me.id }));
     // The legacy user_id column alone does not make a task mine
     await createTask(b.id, b.columnIds[0], { title: 'legacy', user_id: me.id, created_by: boss.id });
     await createTask(b.id, b.columnIds[0], { title: 'nocreator', user_id: me.id });
     await assign(await createTask(b.id, b.columnIds[0], { title: 'theirs', created_by: boss.id }), boss.id);
     const story = await createTask(b.id, b.columnIds[0], { title: 'story', type: 'story' });
     await assign(await createTask(b.id, b.columnIds[0], { title: 'sub', created_by: boss.id, parent_id: story }));

     const list = await call<any[]>('getUserTasks', me.id, me);
     assert.deepEqual(list.map((t) => t.title).slice(0, 2), ['soon', 'late']);
     assert.deepEqual(list.map((t) => t.title).sort(), ['late', 'nodate', 'self', 'soon']);
     assert.equal(list[0].board_title, 'Work');
     assert.deepEqual(list.find((t) => t.title === 'soon').collaborators.map((c: any) => c.id), [me.id]);
     await expectStatus(call('getUserTasks', boss.id, me), 403);
});

test('moving a task into a done column completes it, moving it out reopens it', async () => {
     const owner = await createUser();
     const b = await createBoard(owner, { columns: ['Todo', 'In Progress', 'Gotowe'] });
     const [todo, progress, done] = b.columnIds;
     const completed = async (id: string) => (await getDb().tasks.findUniqueOrThrow({ where: { id } })).completed;

     // From the task view (updateTask)
     const viaView = await createTask(b.id, todo, { title: 'via view' });
     await call('updateTask', { taskId: viaView, data: { column_id: progress } }, owner);
     assert.equal(await completed(viaView), false);
     await call('updateTask', { taskId: viaView, data: { column_id: done, completed: false } }, owner);
     assert.equal(await completed(viaView), true);
     await call('updateTask', { taskId: viaView, data: { column_id: todo, completed: true } }, owner);
     assert.equal(await completed(viaView), false);

     // An explicit toggle in the same save wins over the column
     await call('updateTask', { taskId: viaView, data: { column_id: progress, completed: true } }, owner);
     assert.equal(await completed(viaView), true);

     // From drag and drop (reorderTasks)
     const viaDrag = await createTask(b.id, todo, { title: 'via drag' });
     await call('reorderTasks', { boardId: b.id, tasks: [{ id: viaDrag, sort_order: 0, column_id: done }] }, owner);
     assert.equal(await completed(viaDrag), true);
     await call('reorderTasks', { boardId: b.id, tasks: [{ id: viaDrag, sort_order: 0 }] }, owner);
     assert.equal(await completed(viaDrag), true);
     await call('reorderTasks', { boardId: b.id, tasks: [{ id: viaDrag, sort_order: 0, column_id: progress }] }, owner);
     assert.equal(await completed(viaDrag), false);

     // A story with open subtasks is not completed by a move
     const story = await createTask(b.id, todo, { title: 'story', type: 'story' });
     const sub = await createTask(b.id, todo, { title: 'sub', parent_id: story });
     await call('reorderTasks', { boardId: b.id, tasks: [{ id: story, sort_order: 0, column_id: done }] }, owner);
     assert.equal(await completed(story), false);
     await getDb().tasks.update({ where: { id: sub }, data: { completed: true } });
     await call('updateTask', { taskId: story, data: { column_id: todo } }, owner);
     await call('updateTask', { taskId: story, data: { column_id: done } }, owner);
     assert.equal(await completed(story), true);
});

test('updateTask writes known fields, maps order, records a snapshot of changed fields', async () => {
     const owner = await createUser();
     const b = await createBoard(owner, { columns: ['Todo', 'Done'] });
     const id = await createTask(b.id, b.columnIds[0], { title: 'Old', description: 'a' });
     const t = await call<any>('updateTask', { taskId: id, data: { title: 'New', order: 4, column_id: b.columnIds[1], due_date: '2026-12-31', id: 'hack', created_at: 'x' } }, owner);
     assert.equal(t.title, 'New');
     assert.equal(t.order, 4);
     assert.equal(t.column_id, b.columnIds[1]);
     assert.equal(t.due_date, '2026-12-31');
     assert.equal(t.id, id);

     const snaps = await getDb().task_snapshots.findMany({ where: { task_id: id } });
     assert.equal(snaps.length, 1);
     assert.equal(snaps[0].changed_by, owner.id);
     // Landing in the Done column also completes the task
     assert.deepEqual([...snaps[0].changed_fields].sort(), ['column_id', 'completed', 'due_date', 'title'].sort());
     assert.equal((snaps[0].snapshot as any).title, 'Old');
});

test('updateTask without real changes records no snapshot', async () => {
     const owner = await createUser();
     const b = await createBoard(owner);
     const id = await createTask(b.id, b.columnIds[0], { title: 'Same' });
     await call('updateTask', { taskId: id, data: { title: 'Same' } }, owner);
     assert.equal(await getDb().task_snapshots.count(), 0);
});

test('updateTask: strangers 404, moving to a foreign board 404', async () => {
     const owner = await createUser();
     const other = await createUser();
     const b = await createBoard(owner);
     const foreign = await createBoard(other);
     const id = await createTask(b.id, b.columnIds[0]);
     await expectStatus(call('updateTask', { taskId: id, data: { title: 'x' } }, other), 404);
     await expectStatus(call('updateTask', { taskId: id, data: { board_id: foreign.id, column_id: foreign.columnIds[0] } }, owner), 404);
});

test('updateTaskCompletion, updateTaskDates, removeTask', async () => {
     const owner = await createUser();
     const b = await createBoard(owner);
     const id = await createTask(b.id, b.columnIds[0]);
     assert.deepEqual(await call('updateTaskCompletion', { taskId: id, completed: true }, owner), { success: true });
     assert.equal(await call('updateTaskDates', { taskId: id, start_date: '2026-12-01', end_date: null }, owner), null);
     const row = await getDb().tasks.findUnique({ where: { id } });
     assert.equal(row?.completed, true);
     assert.equal(row?.start_date?.toISOString().slice(0, 10), '2026-12-01');
     assert.equal(row?.end_date, null);
     assert.deepEqual(await call('removeTask', { taskId: id, columnId: b.columnIds[0] }, owner), { id, columnId: b.columnIds[0] });
     assert.equal(await getDb().tasks.count(), 0);
});

test('getPriorities in creation order', async () => {
     const u = await createUser();
     await getDb().priorities.create({ data: { id: 'b', label: 'B', color: '#2', created_at: new Date('2020-01-02') } });
     await getDb().priorities.create({ data: { id: 'a', label: 'A', color: '#1', created_at: new Date('2020-01-01') } });
     assert.deepEqual(await call('getPriorities', undefined, u), [
          { id: 'a', label: 'A', color: '#1' },
          { id: 'b', label: 'B', color: '#2' },
     ]);
});

test('subtasks: add (appended), list in order, complete, reorder, remove', async () => {
     const owner = await createUser();
     const b = await createBoard(owner);
     const story = await createTask(b.id, b.columnIds[0], { title: 'Story', type: 'story' });
     const s1 = await call<any>('addSubtask', { storyId: story, title: 'one', boardId: b.id, columnId: b.columnIds[0] }, owner);
     const s2 = await call<any>('addSubtask', { storyId: story, title: 'two', boardId: b.id, columnId: b.columnIds[0] }, owner);
     assert.equal(s1.order, 0);
     assert.equal(s2.order, 1);
     assert.equal(s2.parent_id, story);
     assert.deepEqual((await call<any[]>('getSubtasks', { storyId: story }, owner)).map((t) => t.title), ['one', 'two']);

     assert.equal(await call('updateSubtaskCompletion', { subtaskId: s1.id, completed: true, storyId: story }, owner), null);
     assert.equal((await getDb().tasks.findUnique({ where: { id: s1.id } }))?.completed, true);

     assert.equal(await call('reorderSubtasks', { storyId: story, subtaskIds: [s2.id, s1.id] }, owner), null);
     assert.deepEqual((await call<any[]>('getSubtasks', { storyId: story }, owner)).map((t) => t.title), ['two', 'one']);

     assert.equal(await call('removeSubtask', { subtaskId: s1.id, storyId: story }, owner), null);
     assert.deepEqual((await call<any[]>('getSubtasks', { storyId: story }, owner)).map((t) => t.title), ['two']);
});

test('subtasks: strangers 404, story from another board rejected', async () => {
     const owner = await createUser();
     const stranger = await createUser();
     const b = await createBoard(owner);
     const other = await createBoard(owner);
     const story = await createTask(b.id, b.columnIds[0], { type: 'story' });
     await expectStatus(call('getSubtasks', { storyId: story }, stranger), 404);
     await expectStatus(call('addSubtask', { storyId: story, title: 'x', boardId: b.id, columnId: b.columnIds[0] }, stranger), 404);
     await expectStatus(call('addSubtask', { storyId: story, title: 'x', boardId: other.id, columnId: other.columnIds[0] }, owner), 400);
});

test('updateTaskType: story drops parent and recurrence; story with subtasks cannot become task', async () => {
     const owner = await createUser();
     const b = await createBoard(owner);
     const parent = await createTask(b.id, b.columnIds[0], { type: 'story' });
     const id = await createTask(b.id, b.columnIds[0], { parent_id: parent, is_recurring: true, recurrence_type: 'daily' });
     const t = await call<any>('updateTaskType', { taskId: id, type: 'story' }, owner);
     assert.equal(t.type, 'story');
     assert.equal(t.parent_id, null);
     const row = await getDb().tasks.findUnique({ where: { id } });
     assert.equal(row?.is_recurring, false);
     assert.equal(row?.recurrence_type, null);

     await createTask(b.id, b.columnIds[0], { parent_id: id });
     await expectStatus(call('updateTaskType', { taskId: id, type: 'task' }, owner), 409);
     assert.equal((await call<any>('updateTaskType', { taskId: id, type: 'bug' }, owner)).type, 'bug');
});

test('reorderColumns and reorderTasks (drag and drop) stay inside the board', async () => {
     const owner = await createUser();
     const b = await createBoard(owner, { columns: ['A', 'B'] });
     const other = await createBoard(owner, { columns: ['X'] });
     const t1 = await createTask(b.id, b.columnIds[0], { sort_order: 0 });
     const t2 = await createTask(b.id, b.columnIds[0], { sort_order: 1 });
     const foreignTask = await createTask(other.id, other.columnIds[0], { sort_order: 5 });

     await call('reorderColumns', { boardId: b.id, columnIds: [b.columnIds[1], b.columnIds[0], other.columnIds[0]] }, owner);
     const cols = await getDb().columns.findMany({ where: { board_id: b.id }, orderBy: { order: 'asc' } });
     assert.deepEqual(cols.map((c) => c.title), ['B', 'A']);
     assert.equal((await getDb().columns.findUnique({ where: { id: other.columnIds[0] } }))?.order, 0);

     const status = await getDb().statuses.findFirstOrThrow({ where: { board_id: b.id } });
     await call('reorderTasks', { boardId: b.id, tasks: [{ id: t2, sort_order: 0, column_id: b.columnIds[1] }, { id: t1, sort_order: 1 }, { id: foreignTask, sort_order: 0 }], statusChange: { taskId: t2, statusId: status.id } }, owner);
     const moved = await getDb().tasks.findUnique({ where: { id: t2 } });
     assert.equal(moved?.column_id, b.columnIds[1]);
     assert.equal(moved?.status_id, status.id);
     assert.equal((await getDb().tasks.findUnique({ where: { id: t1 } }))?.sort_order, 1);
     assert.equal((await getDb().tasks.findUnique({ where: { id: foreignTask } }))?.sort_order, 5);
     await expectStatus(call('reorderTasks', { boardId: b.id, tasks: [{ id: t1, sort_order: 0, column_id: other.columnIds[0] }] }, owner), 400);
     await expectStatus(call('reorderColumns', { boardId: b.id, columnIds: [] }, await createUser()), 404);
});

test('priorities: add, update, delete (system ones stay)', async () => {
     const me = await createUser();
     const p = await call<any>('addPriority', { label: 'Blocker', color: '#000' }, me);
     assert.equal((await call<any>('updatePriority', { id: p.id, label: 'Blocker!', color: '#111' }, me)).label, 'Blocker!');
     await getDb().priorities.create({ data: { id: 'sys', label: 'Sys', color: '#1', is_system: true } });
     await expectStatus(call('deletePriority', { id: 'sys' }, me), 403);
     assert.equal(await call('deletePriority', { id: p.id }, me), null);
     assert.deepEqual((await call<any[]>('getPriorities', undefined, me)).map((x) => x.id), ['sys']);
});

test('getTaskById returns the agent brief fields', async () => {
     const owner = await createUser();
     const board = await createBoard(owner);
     const task = await createTask(board.id, board.columnIds[0], { agent_track: 'tech', agent_autonomy: 'approval', agent_goal: 'p95 < 300 ms', estimate_hours: 2.5, agent_output_url: 'https://github.com/pr/1' });
     const detail = await call<any>('getTaskById', { taskId: task }, owner);
     assert.equal(detail.agent_track, 'tech');
     assert.equal(detail.agent_autonomy, 'approval');
     assert.equal(detail.agent_goal, 'p95 < 300 ms');
     assert.equal(detail.estimate_hours, 2.5);
     assert.equal(detail.agent_output_url, 'https://github.com/pr/1');
     assert.equal(detail.definition_of_done, null);
});

test('getDashboardOverview: columns and top-level tasks of accessible boards only', async () => {
     const me = await createUser();
     const other = await createUser();
     const mine = await createBoard(me, { columns: ['Todo', 'Done'] });
     const hidden = await createBoard(other, { columns: ['Secret'] });
     const story = await createTask(mine.id, mine.columnIds[0], { title: 'Story', due_date: new Date('2026-12-24'), agent_autonomy: 'approval' });
     await createTask(mine.id, mine.columnIds[0], { title: 'Sub', parent_id: story });
     await createTask(hidden.id, hidden.columnIds[0], { title: 'Hidden' });

     const overview = await call<any>('getDashboardOverview', [mine.id, hidden.id], me);
     assert.deepEqual(overview.tasks.map((t: any) => t.title), ['Story']);
     assert.equal(overview.tasks[0].due_date, '2026-12-24');
     assert.equal(overview.tasks[0].agent_autonomy, 'approval');
     // Key shown on the dashboard (approval list): board key + per-board number
     const boardKey = (await getDb().boards.findUniqueOrThrow({ where: { id: mine.id }, select: { key: true } })).key;
     assert.equal(overview.tasks[0].key, `${boardKey}-1`);
     assert.ok(overview.columns.every((c: any) => c.board_id === mine.id));
     assert.ok(overview.columns.some((c: any) => c.title === 'Todo'));
     assert.deepEqual(await call('getDashboardOverview', [], me), { columns: [], tasks: [] });
     assert.deepEqual(await call('getDashboardOverview', [hidden.id], me), { columns: [], tasks: [] });
});

test('getDashboardOverview: tasks carry the person set on the task and the people assigned in the task view', async () => {
     const me = await createUser();
     const martin = await createUser();
     const board = await createBoard(me, { members: [martin], columns: ['Todo'] });
     const given = await createTask(board.id, board.columnIds[0], { title: 'Given', user_id: me.id });
     await getDb().task_collaborators.create({ data: { task_id: given, user_id: martin.id } });
     await createTask(board.id, board.columnIds[0], { title: 'Plain' });

     const overview = await call<any>('getDashboardOverview', [board.id], me);
     const byTitle = Object.fromEntries(overview.tasks.map((t: any) => [t.title, t]));
     assert.equal(byTitle.Given.user_id, me.id);
     assert.deepEqual(byTitle.Given.collaborator_ids, [martin.id]);
     assert.equal(byTitle.Plain.user_id, null);
     assert.deepEqual(byTitle.Plain.collaborator_ids, []);
});

test('rejectTask: back to the given column, reopened, result withdrawn, reason kept as a rejection comment', async () => {
     const owner = await createUser({ name: 'Seb' });
     const stranger = await createUser();
     const b = await createBoard(owner, { columns: ['In Progress', 'Review', 'Done'] });
     const other = await createBoard(stranger);
     const id = await createTask(b.id, b.columnIds[1], { title: 'PR', agent_autonomy: 'approval', agent_output_url: 'https://github.com/x/y/pull/1' });

     await expectStatus(call('rejectTask', { taskId: id, columnId: b.columnIds[0] }, stranger), 404);
     await expectStatus(call('rejectTask', { taskId: id, columnId: other.columnIds[0] }, owner), 400);
     await expectStatus(call('rejectTask', { taskId: id, reason: 'x'.repeat(2001) }, owner), 400);

     const res = await call<any>('rejectTask', { taskId: id, columnId: b.columnIds[0], reason: '  Brak testów  ' }, owner);
     assert.equal(res.withdrawnResult, 'https://github.com/x/y/pull/1');
     const task = await getDb().tasks.findUnique({ where: { id } });
     assert.equal(task?.column_id, b.columnIds[0]);
     assert.equal(task?.completed, false);
     assert.equal(task?.agent_output_url, null);
     const comment = await getDb().task_comments.findUnique({ where: { id: res.commentId } });
     assert.equal(comment?.source, 'rejection');
     assert.equal(comment?.user_id, owner.id);
     assert.equal(comment?.content, 'Odrzucono: Brak testów\n\nWycofany wynik: https://github.com/x/y/pull/1');

     // Without a reason or column: stays where it is, comment says no reason was given
     const again = await call<any>('rejectTask', { taskId: id }, owner);
     assert.equal(again.withdrawnResult, null);
     assert.equal((await getDb().task_comments.findUnique({ where: { id: again.commentId } }))?.content, 'Odrzucono bez podania powodu.');
     assert.equal((await getDb().tasks.findUnique({ where: { id } }))?.column_id, b.columnIds[0]);
});
