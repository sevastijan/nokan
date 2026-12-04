/**
 * Board access boundary, task operations and audit trail of the MCP data layer,
 * against a real database.
 *
 * @module tests/db/mcp-repository
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, createUser, createBoard, createTask, getDb } from './harness';
import { NokanRepository } from '@/app/lib/mcp/repository';
import { McpToolError } from '@/app/lib/mcp/errors';
import { createAuditWriter } from '@/app/lib/mcp/audit';

useTestDatabase();

/**
 * Seed: Seb owns "FrostBase"; is a team member of "Bloomity"; "Obca" belongs to someone else.
 *
 * @returns Users, boards and tasks of the scenario
 */
async function seed() {
     const db = getDb();
     const seb = await createUser({ name: 'Seb', email: 'seb@example.com' });
     const ola = await createUser({ name: 'Ola', email: 'ola@example.com' });
     const obcy = await createUser({ name: 'Obcy', email: 'obcy@example.com' });
     const frost = await createBoard(seb, { title: 'FrostBase', columns: ['Kolejka', 'Dziś', 'W toku', 'Do akceptacji'] });
     const bloom = await createBoard(ola, { title: 'Bloomity', members: [seb], columns: ['Backlog'] });
     const obca = await createBoard(obcy, { title: 'Obca', columns: ['Backlog'] });
     const status = await db.statuses.create({ data: { board_id: frost.id, label: 'Nowe', order_index: -1 } });
     await db.priorities.create({ data: { id: 'p-high', label: 'High', color: '#f00' } });
     const taskObca = await createTask(obca.id, obca.columnIds[0], { title: 'Sekret' });
     const taskBloom = await createTask(bloom.id, bloom.columnIds[0], { title: 'Fix webhook' });
     return { seb, ola, obcy, frost, bloom, obca, status, taskObca, taskBloom };
}

test('accessible boards: owned and boards of their own team, never others', async () => {
     const s = await seed();
     const repo = new NokanRepository(getDb(), s.seb.id);
     assert.deepEqual((await repo.listBoards()).map((b) => [b.title, b.is_owner]), [
          ['Bloomity', false],
          ['FrostBase', true],
     ]);
     await assert.rejects(repo.requireBoard(s.obca.id), McpToolError);
});

test('tasks on inaccessible boards are invisible and immutable', async () => {
     const s = await seed();
     const repo = new NokanRepository(getDb(), s.seb.id);
     await assert.rejects(repo.getTask(s.taskObca), McpToolError);
     await assert.rejects(repo.getTask('not-a-uuid'), McpToolError);
     await assert.rejects(repo.updateTask(s.taskObca, { title: 'x' }), McpToolError);
     await assert.rejects(repo.moveTask(s.taskObca, { columnTitle: 'Backlog' }), McpToolError);
     await assert.rejects(repo.addComment(s.taskObca, 'hi'), McpToolError);
     await assert.rejects(repo.listComments(s.taskObca), McpToolError);
     assert.deepEqual((await repo.listTasks({ limit: 50 })).map((t) => t.id), [s.taskBloom]);
     assert.equal((await getDb().tasks.findUnique({ where: { id: s.taskObca } }))?.title, 'Sekret');
});

test('create_task with agent fields lands at the end of the column with defaults', async () => {
     const s = await seed();
     const repo = new NokanRepository(getDb(), s.seb.id);
     const first = await repo.createTask(s.frost.id, {}, { title: 'First' });
     const task = await repo.createTask(
          s.frost.id,
          { columnTitle: 'kolejka' },
          { title: 'Landing FAQ', priority: 'high', agent_track: 'marketing', agent_autonomy: 'approval', agent_goal: 'CR 1% -> 2%', estimate_hours: 2.5, due_date: '2026-12-24' },
     );
     assert.equal(task.column?.title, 'Kolejka');
     assert.equal(task.priority, 'High');
     assert.equal(task.status?.label, 'Nowe');
     assert.equal(task.agent_track, 'marketing');
     assert.equal(task.estimate_hours, 2.5);
     assert.equal(task.due_date, '2026-12-24');
     assert.equal(task.board.title, 'FrostBase');
     const row = await getDb().tasks.findUnique({ where: { id: task.id } });
     const firstRow = await getDb().tasks.findUnique({ where: { id: first.id } });
     assert.equal(row?.created_by, s.seb.id);
     assert.equal(row?.type, 'task');
     assert.equal(row?.sort_order, (firstRow?.sort_order ?? 0) + 1);
});

test('create_task rejects unknown column, priority, foreign status and outsider assignee', async () => {
     const s = await seed();
     const repo = new NokanRepository(getDb(), s.seb.id);
     await assert.rejects(repo.createTask(s.frost.id, { columnTitle: 'Nope' }, { title: 'x' }), /Brak kolumny/);
     await assert.rejects(repo.createTask(s.frost.id, {}, { title: 'x', priority: 'Mega' }), /Nieznany priorytet/);
     await assert.rejects(repo.createTask(s.frost.id, {}, { title: 'x', assignee_email: 'obcy@example.com' }), /nie ma dostępu/);
     await assert.rejects(repo.createTask(s.frost.id, {}, { title: 'x', assignee_email: 'nobody@example.com' }), /nie ma dostępu/);
     await assert.rejects(repo.createTask(s.frost.id, { columnId: s.obca.columnIds[0] }, { title: 'x' }), /nie należy/);
     await assert.rejects(repo.createTask(s.bloom.id, {}, { title: 'x', status_id: s.status.id }), /Status nie należy/);
     await assert.rejects(repo.createTask(s.obca.id, {}, { title: 'x' }), McpToolError);
});

test('assignee must have access: team member of the board is accepted (e-mail case-insensitive)', async () => {
     const s = await seed();
     const repo = new NokanRepository(getDb(), s.seb.id);
     const task = await repo.createTask(s.bloom.id, {}, { title: 'Review', assignee_email: 'OLA@example.com' });
     assert.equal(task.assignee?.email, 'ola@example.com');
     const cleared = await repo.updateTask(task.id, { assignee_email: null });
     assert.equal(cleared.assignee, null);
});

test('subtasks: same board only, one level deep', async () => {
     const s = await seed();
     const repo = new NokanRepository(getDb(), s.seb.id);
     const parent = await repo.createTask(s.frost.id, {}, { title: 'Story' });
     const child = await repo.createTask(s.frost.id, {}, { title: 'Sub' }, parent.id);
     assert.equal(child.parent_id, parent.id);
     await assert.rejects(repo.createTask(s.frost.id, {}, { title: 'Sub-sub' }, child.id), /własnych podzadań/);
     await assert.rejects(repo.createTask(s.bloom.id, {}, { title: 'Elsewhere' }, parent.id), /innej tablicy/);
     // list_tasks shows top-level tasks only
     assert.deepEqual((await repo.listTasks({ boardId: s.frost.id, limit: 50 })).map((t) => t.title), ['Story']);
});

test('list_tasks filters by column title, agent fields, completion and query', async () => {
     const s = await seed();
     const repo = new NokanRepository(getDb(), s.seb.id);
     await repo.createTask(s.frost.id, { columnTitle: 'Dziś' }, { title: 'Ads 100% test', agent_track: 'marketing', agent_autonomy: 'auto' });
     await repo.createTask(s.frost.id, {}, { title: 'Fix login', agent_track: 'tech', completed: true });
     const t = (f: Parameters<NokanRepository['listTasks']>[0]) => repo.listTasks(f).then((r) => r.map((x) => x.title).sort());
     assert.deepEqual(await t({ boardId: s.frost.id, columnTitle: 'dziś', limit: 50 }), ['Ads 100% test']);
     assert.deepEqual(await t({ agentTrack: 'tech', limit: 50 }), ['Fix login']);
     assert.deepEqual(await t({ agentAutonomy: 'auto', limit: 50 }), ['Ads 100% test']);
     assert.deepEqual(await t({ completed: true, limit: 50 }), ['Fix login']);
     assert.deepEqual(await t({ query: '100%', limit: 50 }), ['Ads 100% test']);
     assert.deepEqual(await t({ query: 'WEBHOOK', limit: 50 }), ['Fix webhook']);
     await assert.rejects(repo.listTasks({ columnTitle: 'Dziś', limit: 5 }), /wymaga board_id/);
});

test('update_task changes fields, clears with null, refuses an empty change', async () => {
     const s = await seed();
     const repo = new NokanRepository(getDb(), s.seb.id);
     const task = await repo.createTask(s.frost.id, {}, { title: 'A', priority: 'High', due_date: '2026-12-10' });
     const updated = await repo.updateTask(task.id, { title: 'B', priority: null, due_date: null, agent_output_url: 'https://pr/1' });
     assert.equal(updated.title, 'B');
     assert.equal(updated.priority, null);
     assert.equal(updated.due_date, null);
     assert.equal(updated.agent_output_url, 'https://pr/1');
     await assert.rejects(repo.updateTask(task.id, {}), /przynajmniej jedno pole/);
});

test('move_task moves within the board and reports the source column', async () => {
     const s = await seed();
     const repo = new NokanRepository(getDb(), s.seb.id);
     const created = await repo.createTask(s.frost.id, {}, { title: 'PR' });
     const { task, from } = await repo.moveTask(created.id, { columnTitle: 'Do akceptacji' });
     assert.equal(from, 'Kolejka');
     assert.equal(task.column?.title, 'Do akceptacji');
     const same = await repo.moveTask(created.id, { columnTitle: 'Do akceptacji' });
     assert.equal(same.from, 'Do akceptacji');
     await assert.rejects(repo.moveTask(created.id, {}), /Podaj column_id/);
});

test('move_task into a done column completes the task, moving it out reopens it', async () => {
     const s = await seed();
     const db = getDb();
     const board = await createBoard(s.seb, { title: 'Nokan Growth', columns: ['To Do', 'In Progress', 'Done'] });
     const repo = new NokanRepository(db, s.seb.id);
     const created = await repo.createTask(board.id, {}, { title: 'Ship it' });
     const done = await repo.moveTask(created.id, { columnTitle: 'Done' });
     assert.equal(done.task.completed, true);
     const back = await repo.moveTask(created.id, { columnTitle: 'In Progress' });
     assert.equal(back.task.completed, false);
     // Moves between open columns leave the flag alone
     const open = await repo.moveTask(created.id, { columnTitle: 'To Do' });
     assert.equal(open.task.completed, false);
     // A story with open subtasks is not completed by a move
     const story = await createTask(board.id, board.columnIds[0], { title: 'Epic', type: 'story' });
     await createTask(board.id, board.columnIds[0], { title: 'Sub', parent_id: story });
     const epic = await repo.moveTask(story, { columnTitle: 'Done' });
     assert.equal(epic.task.completed, false);
});

test('list_tasks rejected_since: only tasks rejected since then, with the latest rejection comment', async () => {
     const s = await seed();
     const db = getDb();
     const repo = new NokanRepository(db, s.seb.id);
     const rejected = await repo.createTask(s.frost.id, {}, { title: 'Landing' });
     const untouched = await repo.createTask(s.frost.id, {}, { title: 'Blog' });
     const old = await repo.createTask(s.frost.id, {}, { title: 'Stare' });
     await db.task_comments.create({ data: { task_id: old.id, user_id: s.seb.id, content: 'Odrzucono: dawno', source: 'rejection', created_at: new Date('2026-01-01T00:00:00Z') } });
     await db.task_comments.create({ data: { task_id: untouched.id, user_id: s.seb.id, content: 'Zwykły komentarz', source: 'user' } });
     await db.task_comments.create({ data: { task_id: rejected.id, user_id: s.seb.id, content: 'Odrzucono: za długi tekst', source: 'rejection' } });

     const since = '2026-06-01T00:00:00.000Z';
     const items = await repo.listTasks({ rejectedSince: since, limit: 50 });
     assert.deepEqual(items.map((t) => t.title), ['Landing']);
     assert.equal(items[0].rejection?.comment, 'Odrzucono: za długi tekst');
     assert.equal(items[0].rejection?.by, 'Seb');
     // Without the filter tasks carry no rejection field
     assert.equal('rejection' in (await repo.listTasks({ limit: 50 }))[0], false);
});

test('comments are written as the user with source mcp; API comments show their e-mail', async () => {
     const s = await seed();
     const repo = new NokanRepository(getDb(), s.seb.id);
     await getDb().task_comments.create({ data: { task_id: s.taskBloom, content: 'via api', source: 'api', author_email: 'bot@x.io', created_at: new Date('2020-01-01') } });
     await repo.addComment(s.taskBloom, 'Zrobione, PR #12');
     const comments = await repo.listComments(s.taskBloom);
     assert.deepEqual(comments.map((c) => [c.author, c.source]), [
          ['bot@x.io', 'api'],
          ['Seb', 'mcp'],
     ]);
});

test('create_board makes the user owner and team member', async () => {
     const s = await seed();
     const repo = new NokanRepository(getDb(), s.ola.id);
     const { board, columns } = await repo.createBoard('HeyWesele', ['Kolejka', 'Dziś']);
     assert.deepEqual(columns.map((c) => c.title), ['Kolejka', 'Dziś']);
     assert.ok((await repo.listBoards()).some((b) => b.id === board.id));
     const fresh = new NokanRepository(getDb(), s.ola.id);
     assert.ok((await fresh.listBoards()).some((b) => b.id === board.id && b.is_owner));
     assert.equal(await getDb().team_members.count({ where: { user_id: s.ola.id, teams: { board_id: board.id } } }), 1);
});

test('audit writer stores the entry with redacted message and never throws', async () => {
     const s = await seed();
     const write = createAuditWriter(getDb(), { userId: s.seb.id, email: s.seb.email, clientId: 'c1', requestId: 'r1' });
     await write({ tool: 'create_task', args: { board_id: s.frost.id }, outcome: 'error', message: 'failed with token=abc123' });
     const [row] = await getDb().mcp_audit_log.findMany();
     assert.equal(row.tool, 'create_task');
     assert.deepEqual(row.args, { board_id: s.frost.id });
     assert.equal(row.message, 'failed with token=***');

     // A broken write (unknown user -> FK violation) is swallowed
     const broken = createAuditWriter(getDb(), { userId: '00000000-0000-0000-0000-000000000000', email: 'x', clientId: 'c', requestId: 'r' });
     const original = console.error;
     console.error = () => {};
     try {
          await broken({ tool: 't', args: {}, outcome: 'ok' });
     } finally {
          console.error = original;
     }
     assert.equal(await getDb().mcp_audit_log.count(), 1);
});

test('writes on an inaccessible board are rejected for every write path', async () => {
     const s = await seed();
     const repo = new NokanRepository(getDb(), s.seb.id);
     const before = await getDb().tasks.count();
     await assert.rejects(repo.createTask(s.obca.id, {}, { title: 'x' }), McpToolError);
     await assert.rejects(repo.createTask(s.frost.id, {}, { title: 'x' }, s.taskObca), McpToolError);
     await assert.rejects(repo.updateTask(s.taskObca, { completed: true }), McpToolError);
     await assert.rejects(repo.listComments(s.taskObca), McpToolError);
     await assert.rejects(repo.listTasks({ boardId: s.obca.id, limit: 10 }), McpToolError);
     assert.equal(await getDb().tasks.count(), before);
     assert.equal(await getDb().task_comments.count(), 0);
});

test('references from another board cannot be smuggled into an accessible task', async () => {
     const s = await seed();
     const foreignStatus = await getDb().statuses.create({ data: { board_id: s.obca.id, label: 'Obcy', order_index: -1 } });
     const repo = new NokanRepository(getDb(), s.seb.id);
     const own = await repo.createTask(s.frost.id, {}, { title: 'Own' });
     await assert.rejects(repo.moveTask(own.id, { columnId: s.obca.columnIds[0] }), /nie należy/);
     await assert.rejects(repo.updateTask(own.id, { status_id: foreignStatus.id }), /nie należy/);
     await assert.rejects(repo.createTask(s.frost.id, {}, { title: 'x' }, s.taskBloom), /innej tablicy/);
     assert.equal((await getDb().tasks.findUnique({ where: { id: own.id } }))?.column_id, s.frost.columnIds[0]);
});

test('access follows board membership only: removal and client assignment grant nothing', async () => {
     const s = await seed();
     await getDb().team_members.deleteMany({ where: { team_id: s.bloom.teamId, user_id: s.seb.id } });
     const removed = new NokanRepository(getDb(), s.seb.id);
     await assert.rejects(removed.updateTask(s.taskBloom, { title: 'x' }), McpToolError);
     await assert.rejects(removed.addComment(s.taskBloom, 'hi'), McpToolError);

     await getDb().board_clients.create({ data: { board_id: s.obca.id, client_id: s.seb.id } });
     await assert.rejects(new NokanRepository(getDb(), s.seb.id).requireBoard(s.obca.id), McpToolError);
});
