/**
 * Task keys (`NG-12`): board keys and task numbers assigned by triggers, keys
 * returned by RPC and MCP, editing the board key and resolving a key.
 *
 * @module tests/db/task-keys
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, createUser, createBoard, createTask, getDb, call, expectStatus } from './harness';
import { NokanRepository } from '@/app/lib/mcp/repository';
import { McpToolError } from '@/app/lib/mcp/errors';
import { formatTaskKey, parseTaskKey, normalizeBoardKey } from '@/lib/task-key';
import type { Board, TaskDetail } from '@/app/types/globalTypes';
import { loadTaskKey, resolveTaskPath } from '@/server/services/taskLinks';
import { sendTaskEmail } from '@/server/services/taskEmail';

useTestDatabase();

/**
 * @param boardId - Board id
 * @returns The board key stored in the database
 */
async function boardKey(boardId: string): Promise<string> {
     return (await getDb().boards.findUniqueOrThrow({ where: { id: boardId }, select: { key: true } })).key;
}

test('helpers format, parse and validate keys', () => {
     assert.equal(formatTaskKey('NG', 12), 'NG-12');
     assert.equal(formatTaskKey('', 12), null);
     assert.equal(formatTaskKey('NG', 0), null);
     assert.deepEqual(parseTaskKey(' ng-12 '), { boardKey: 'NG', number: 12 });
     assert.equal(parseTaskKey('NG-0'), null);
     assert.equal(parseTaskKey('1A-3'), null);
     assert.equal(parseTaskKey('d4e5f6'), null);
     assert.equal(normalizeBoardKey(' blm '), 'BLM');
     assert.equal(normalizeBoardKey('B'), null);
     assert.equal(normalizeBoardKey('TOOLONG'), null);
     assert.equal(normalizeBoardKey('B-1'), null);
});

test('new boards get a unique key from their title', async () => {
     const seb = await createUser();
     const a = await createBoard(seb, { title: 'Nokan Growth' });
     const b = await createBoard(seb, { title: 'Nokan Grow' });
     const c = await createBoard(seb, { title: 'Żółć' });
     const d = await createBoard(seb, { title: '' });
     assert.equal(await boardKey(a.id), 'NG');
     assert.equal(await boardKey(b.id), 'NG2');
     assert.equal(await boardKey(c.id), 'ZOL');
     assert.equal(await boardKey(d.id), 'BRD');
});

test('tasks are numbered per board, numbers never change and follow a move to another board', async () => {
     const db = getDb();
     const seb = await createUser();
     const a = await createBoard(seb, { title: 'Alpha Beta' });
     const b = await createBoard(seb, { title: 'Gamma' });
     const t1 = await createTask(a.id, a.columnIds[0]);
     const t2 = await createTask(a.id, a.columnIds[0], { number: 99 });
     const t3 = await createTask(b.id, b.columnIds[0]);
     const num = async (id: string) => (await db.tasks.findUniqueOrThrow({ where: { id }, select: { number: true } })).number;
     assert.deepEqual([await num(t1), await num(t2), await num(t3)], [1, 2, 1]);

     await db.tasks.update({ where: { id: t1 }, data: { number: 50, title: 'renamed' } });
     assert.equal(await num(t1), 1);

     await db.tasks.update({ where: { id: t2 }, data: { board_id: b.id, column_id: b.columnIds[0] } });
     assert.equal(await num(t2), 2);
     assert.equal((await db.boards.findUniqueOrThrow({ where: { id: b.id } })).task_counter, 2);
});

test('getBoard, getTaskById and addTask return the key', async () => {
     const seb = await createUser();
     const board = await createBoard(seb, { title: 'Nokan Growth' });
     const taskId = await createTask(board.id, board.columnIds[0], { title: 'First' });

     const loaded = await call<Board>('getBoard', board.id, seb);
     assert.equal(loaded.key, 'NG');
     assert.equal(loaded.columns[0].tasks[0].key, 'NG-1');

     const detail = await call<TaskDetail>('getTaskById', { taskId }, seb);
     assert.equal(detail.key, 'NG-1');

     const added = await call<{ key: string }>('addTask', { column_id: board.columnIds[0], title: 'Second' }, seb);
     assert.equal(added.key, 'NG-2');
});

test('updateBoardKey validates, rejects a taken key and renames every task key', async () => {
     const seb = await createUser();
     const ola = await createUser();
     const board = await createBoard(seb, { title: 'Nokan Growth', members: [ola] });
     await createBoard(seb, { title: 'Bloomity' });
     const taskId = await createTask(board.id, board.columnIds[0]);

     await expectStatus(call('updateBoardKey', { boardId: board.id, key: 'x' }, seb), 400);
     await expectStatus(call('updateBoardKey', { boardId: board.id, key: 'BLO' }, seb), 409);
     await expectStatus(call('updateBoardKey', { boardId: board.id, key: 'NOK' }, ola), 403);

     assert.deepEqual(await call('updateBoardKey', { boardId: board.id, key: ' nok ' }, seb), { id: board.id, key: 'NOK' });
     assert.equal((await call<TaskDetail>('getTaskById', { taskId }, seb)).key, 'NOK-1');
});

test('resolveTaskKey finds the task and checks board access', async () => {
     const seb = await createUser();
     const obcy = await createUser();
     const board = await createBoard(seb, { title: 'Nokan Growth' });
     const taskId = await createTask(board.id, board.columnIds[0]);

     assert.deepEqual(await call('resolveTaskKey', { key: 'ng-1' }, seb), { taskId, boardId: board.id });
     await expectStatus(call('resolveTaskKey', { key: 'NG-2' }, seb), 404);
     await expectStatus(call('resolveTaskKey', { key: 'nonsense' }, seb), 400);
     await expectStatus(call('resolveTaskKey', { key: 'NG-1' }, obcy), 404);
});

test('MCP: tasks carry keys, get_task and update accept a key, list_tasks finds by key', async () => {
     const seb = await createUser();
     const obcy = await createUser();
     const board = await createBoard(seb, { title: 'Nokan Growth' });
     const foreign = await createBoard(obcy, { title: 'Obca' });
     await createTask(foreign.id, foreign.columnIds[0], { title: 'Sekret' });
     const first = await createTask(board.id, board.columnIds[0], { title: 'First' });
     await createTask(board.id, board.columnIds[0], { title: 'Second' });

     const repo = new NokanRepository(getDb(), seb.id);
     assert.equal((await repo.listBoards())[0].key, 'NG');

     const byKey = await repo.getTask('NG-1');
     assert.equal(byKey.id, first);
     assert.equal(byKey.key, 'NG-1');

     const updated = await repo.updateTask('NG-2', { title: 'Second v2' });
     assert.equal(updated.key, 'NG-2');
     assert.equal(updated.title, 'Second v2');

     assert.deepEqual((await repo.listTasks({ query: 'ng-2', limit: 50 })).map((t) => t.key), ['NG-2']);
     assert.deepEqual(
          (await repo.listTasks({ limit: 50 })).map((t) => t.key).sort(),
          ['NG-1', 'NG-2'],
     );

     await assert.rejects(repo.getTask('OBC-1'), McpToolError);
     await assert.rejects(repo.getTask('NG-9'), McpToolError);
});

test('short links: MCP tasks carry a /t/<key> url, server links resolve the key', async () => {
     const seb = await createUser();
     const board = await createBoard(seb, { title: 'Nokan Growth' });
     const taskId = await createTask(board.id, board.columnIds[0], { title: 'First' });

     const repo = new NokanRepository(getDb(), seb.id);
     const view = await repo.getTask('NG-1');
     assert.match(view.url, /\/t\/NG-1$/);
     assert.ok(!view.url.includes(board.id), 'the short link carries no board id');

     assert.equal(await loadTaskKey(getDb(), taskId), 'NG-1');
     assert.equal(await resolveTaskPath(getDb(), board.id, taskId), '/t/NG-1');
     // A task that cannot be found keeps the id link instead of losing it
     const missing = '00000000-0000-0000-0000-000000000000';
     assert.equal(await loadTaskKey(getDb(), missing), null);
     assert.equal(await resolveTaskPath(getDb(), board.id, missing), `/board/${board.id}/task/${missing}`);
});

test('short links: task e-mails get the key for the short address', async () => {
     const seb = await createUser();
     const ania = await createUser();
     const board = await createBoard(seb, { title: 'Nokan Growth', members: [ania] });
     const taskId = await createTask(board.id, board.columnIds[0], { title: 'First' });

     const sent: Array<{ taskKey?: string | null }> = [];
     const send = async (payload: { taskKey?: string | null }) => {
          sent.push(payload);
          return { success: true };
     };
     const result = await sendTaskEmail(getDb(), { type: 'task_assigned', taskId, taskTitle: 'First', boardId: board.id, recipientId: ania.id }, seb.email, send as never);
     assert.deepEqual(result, { status: 'sent' });
     assert.equal(sent[0].taskKey, 'NG-1');
});
