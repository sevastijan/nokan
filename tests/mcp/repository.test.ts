/**
 * Tests of the board access boundary and task operations in NokanRepository.
 * Run: npm run test:mcp
 *
 * @module tests/mcp/repository
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NokanRepository } from '../../src/app/lib/mcp/repository';
import { McpToolError } from '../../src/app/lib/mcp/errors';
import { FakeSupabase } from './fake-supabase';

/**
 * Seed: Seb owns "FrostBase"; is a team member of "Bloomity"; "Obca" belongs to someone else.
 *
 * @returns Fake database
 */
function seed(): FakeSupabase {
     return new FakeSupabase({
          users: [
               { id: 'seb', email: 'seb@example.com', name: 'Seb' },
               { id: 'ola', email: 'ola@example.com', name: 'Ola' },
               { id: 'obcy', email: 'obcy@example.com', name: 'Obcy' },
          ],
          boards: [
               { id: 'b-frost', title: 'FrostBase', user_id: 'seb' },
               { id: 'b-bloom', title: 'Bloomity', user_id: 'ola' },
               { id: 'b-obca', title: 'Obca', user_id: 'obcy' },
          ],
          teams: [
               { id: 't-bloom', board_id: 'b-bloom', name: 'Bloomity' },
               { id: 't-obca', board_id: 'b-obca', name: 'Obca' },
          ],
          team_members: [
               { team_id: 't-bloom', user_id: 'seb' },
               { team_id: 't-bloom', user_id: 'ola' },
               { team_id: 't-obca', user_id: 'obcy' },
          ],
          team_boards: [],
          columns: [
               { id: 'c-frost-1', board_id: 'b-frost', title: 'Kolejka', order: 0 },
               { id: 'c-frost-2', board_id: 'b-frost', title: 'Do akceptacji', order: 3 },
               { id: 'c-bloom-1', board_id: 'b-bloom', title: 'Backlog', order: 0 },
               { id: 'c-obca-1', board_id: 'b-obca', title: 'Backlog', order: 0 },
          ],
          statuses: [{ id: 's-frost', board_id: 'b-frost', label: 'Nowe', order_index: 0 }],
          priorities: [{ id: 'p-high', label: 'High' }],
          tasks: [
               { id: 'task-obca', title: 'Sekret', board_id: 'b-obca', column_id: 'c-obca-1', parent_id: null, completed: false, sort_order: 0, updated_at: '2026-01-02' },
               { id: 'task-bloom', title: 'Fix webhook', board_id: 'b-bloom', column_id: 'c-bloom-1', parent_id: null, completed: false, sort_order: 0, updated_at: '2026-01-03' },
          ],
          task_comments: [],
     });
}

test('accessible boards: owned and team boards, never others', async () => {
     const repo = new NokanRepository(seed() as never, 'seb');
     const titles = (await repo.listBoards()).map((b) => b.title);
     assert.deepEqual(titles, ['Bloomity', 'FrostBase']);
     await assert.rejects(repo.requireBoard('b-obca'), McpToolError);
});

test('tasks on inaccessible boards are invisible and immutable', async () => {
     const repo = new NokanRepository(seed() as never, 'seb');
     await assert.rejects(repo.getTask('task-obca'), McpToolError);
     await assert.rejects(repo.updateTask('task-obca', { title: 'x' }), McpToolError);
     await assert.rejects(repo.moveTask('task-obca', { columnTitle: 'Backlog' }), McpToolError);
     await assert.rejects(repo.addComment('task-obca', 'hi'), McpToolError);
     const all = await repo.listTasks({ limit: 50 });
     assert.deepEqual(all.map((t) => t.id), ['task-bloom']);
});

test('create_task with agent fields lands at the end of the column with defaults', async () => {
     const db = seed();
     const repo = new NokanRepository(db as never, 'seb');
     const task = await repo.createTask(
          'b-frost',
          { columnTitle: 'kolejka' },
          { title: 'Landing FAQ', priority: 'high', agent_track: 'marketing', agent_autonomy: 'approval', agent_goal: 'CR 1% -> 2%', estimate_hours: 2 }
     );
     assert.equal(task.column?.title, 'Kolejka');
     assert.equal(task.priority, 'High');
     assert.equal(task.status?.label, 'Nowe');
     assert.equal(task.agent_track, 'marketing');
     const row = db.tables.tasks.find((t) => t.id === task.id)!;
     assert.equal(row.created_by, 'seb');
     assert.equal(row.type, 'task');
});

test('create_task rejects unknown column, priority and outsider assignee', async () => {
     const repo = new NokanRepository(seed() as never, 'seb');
     await assert.rejects(repo.createTask('b-frost', { columnTitle: 'Nope' }, { title: 'x' }), /Brak kolumny/);
     await assert.rejects(repo.createTask('b-frost', {}, { title: 'x', priority: 'Mega' }), /Nieznany priorytet/);
     await assert.rejects(repo.createTask('b-frost', {}, { title: 'x', assignee_email: 'obcy@example.com' }), /nie ma dostępu/);
     await assert.rejects(repo.createTask('b-frost', { columnId: 'c-obca-1' }, { title: 'x' }), /nie należy/);
});

test('assignee must have access: team member of the board is accepted', async () => {
     const repo = new NokanRepository(seed() as never, 'seb');
     const task = await repo.createTask('b-bloom', {}, { title: 'Review', assignee_email: 'OLA@example.com' });
     assert.equal(task.assignee?.email, 'ola@example.com');
});

test('move_task moves within the board and reports the source column', async () => {
     const repo = new NokanRepository(seed() as never, 'seb');
     const created = await repo.createTask('b-frost', {}, { title: 'PR' });
     const { task, from } = await repo.moveTask(created.id, { columnTitle: 'Do akceptacji' });
     assert.equal(from, 'Kolejka');
     assert.equal(task.column?.title, 'Do akceptacji');
});

test('comments are written as the user with source mcp', async () => {
     const db = seed();
     const repo = new NokanRepository(db as never, 'seb');
     await repo.addComment('task-bloom', 'Zrobione, PR #12');
     const comments = await repo.listComments('task-bloom');
     assert.equal(comments[0].author, 'Seb');
     assert.equal(comments[0].source, 'mcp');
});

test('create_board makes the user owner and team member', async () => {
     const db = seed();
     const repo = new NokanRepository(db as never, 'ola');
     const { board, columns } = await repo.createBoard('HeyWesele', ['Kolejka', 'Dziś']);
     assert.deepEqual(columns.map((c) => c.title), ['Kolejka', 'Dziś']);
     assert.ok((await repo.listBoards()).some((b) => b.id === board.id));
     const fresh = new NokanRepository(db as never, 'ola');
     assert.ok((await fresh.listBoards()).some((b) => b.id === board.id));
});

test('writes on an inaccessible board are rejected for every write path', async () => {
     const db = seed();
     const repo = new NokanRepository(db as never, 'seb');
     const before = db.tables.tasks.length;
     await assert.rejects(repo.createTask('b-obca', {}, { title: 'x' }), McpToolError);
     await assert.rejects(repo.createTask('b-frost', {}, { title: 'x' }, 'task-obca'), McpToolError);
     await assert.rejects(repo.updateTask('task-obca', { completed: true }), McpToolError);
     await assert.rejects(repo.listComments('task-obca'), McpToolError);
     await assert.rejects(repo.listTasks({ boardId: 'b-obca', limit: 10 }), McpToolError);
     assert.equal(db.tables.tasks.length, before);
     assert.equal(db.tables.task_comments.length, 0);
});

test('references from another board cannot be smuggled into an accessible task', async () => {
     const db = seed();
     db.tables.statuses.push({ id: 's-obca', board_id: 'b-obca', label: 'Obcy', order_index: 0 });
     const repo = new NokanRepository(db as never, 'seb');
     const own = await repo.createTask('b-frost', {}, { title: 'Own' });
     await assert.rejects(repo.moveTask(own.id, { columnId: 'c-obca-1' }), /nie należy/);
     await assert.rejects(repo.updateTask(own.id, { status_id: 's-obca' }), /nie należy/);
     await assert.rejects(repo.createTask('b-frost', {}, { title: 'x' }, 'task-bloom'), /innej tablicy/);
     assert.equal(db.tables.tasks.find((t) => t.id === own.id)!.column_id, 'c-frost-1');
});

test('access follows membership: team_boards link grants it, removal and client assignment do not', async () => {
     const db = seed();
     db.tables.team_boards.push({ team_id: 't-bloom', board_id: 'b-obca' });
     assert.ok((await new NokanRepository(db as never, 'ola').listBoards()).some((b) => b.id === 'b-obca'));

     db.tables.team_boards.length = 0;
     db.tables.team_members.splice(db.tables.team_members.findIndex((m) => m.team_id === 't-bloom' && m.user_id === 'seb'), 1);
     const removed = new NokanRepository(db as never, 'seb');
     await assert.rejects(removed.updateTask('task-bloom', { title: 'x' }), McpToolError);
     await assert.rejects(removed.addComment('task-bloom', 'hi'), McpToolError);

     (db.tables as Record<string, Array<Record<string, unknown>>>).board_clients = [{ board_id: 'b-obca', client_id: 'seb' }];
     await assert.rejects(new NokanRepository(db as never, 'seb').requireBoard('b-obca'), McpToolError);
});
