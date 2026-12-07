/**
 * Weekly MCP error report: rows read from mcp_audit_log with the target board
 * resolved, scoped to one account, against a real database.
 *
 * @module tests/db/mcp-error-report
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, createUser, createBoard, createTask, getDb } from './harness';
import { NokanRepository } from '@/app/lib/mcp/repository';
import { buildMcpErrorReport, fetchMcpErrorData, mcpErrorDataPsql } from '@/server/reports/mcp-errors';

useTestDatabase();

test('failed calls resolve their board from board_id, task id, task key and page id', async () => {
     const db = getDb();
     const seb = await createUser({ email: 'seb@example.com' });
     const ola = await createUser({ email: 'ola@example.com' });
     const frost = await createBoard(seb, { title: 'FrostBase', columns: ['Backlog'] });
     const bloom = await createBoard(seb, { title: 'Bloomity', columns: ['To Do'] });
     const task = await createTask(frost.id, frost.columnIds[0], { title: 'A' });
     const row = await db.tasks.findUniqueOrThrow({ where: { id: task }, select: { number: true, boards: { select: { key: true } } } });
     const page = await db.wiki_pages.create({ data: { title: 'Plan', board_id: bloom.id } });
     const log = (user: string, tool: string, args: object, outcome = 'error', message = 'Brak kolumny "QA"', days = 0) =>
          db.mcp_audit_log.create({ data: { user_id: user, tool, args, outcome, message, created_at: new Date(Date.now() - days * 86_400_000) } });
     await log(seb.id, 'move_task', { task_id: task, column_title: 'QA' });
     await log(seb.id, 'move_task', { task_id: `${row.boards.key}-${row.number}`.toLowerCase() });
     await log(seb.id, 'create_task', { board_id: bloom.id });
     await log(seb.id, 'update_doc', { page_id: page.id }, 'error', 'Nie znaleziono strony');
     await log(seb.id, 'get_task', { task_id: 'XX-999' }, 'error', 'Nie znaleziono zadania XX-999');
     await log(seb.id, 'create_task', { board_id: bloom.id }, 'ok', 'Utworzono');
     await log(seb.id, 'move_task', { task_id: task }, 'error', 'stary', 9);
     await log(ola.id, 'move_task', { task_id: task });

     const all = await fetchMcpErrorData(db, { days: 7 });
     assert.equal(all.errors.length, 6);
     const mine = await new NokanRepository(db, seb.id).mcpErrorData(7);
     assert.deepEqual(mine.errors.map((e) => [e.tool, e.board_title]), [
          ['move_task', 'FrostBase'],
          ['move_task', 'FrostBase'],
          ['create_task', 'Bloomity'],
          ['update_doc', 'Bloomity'],
          ['get_task', null],
     ]);
     const report = buildMcpErrorReport(mine);
     assert.equal(report.key_write_errors, 3);
     assert.deepEqual(report.by_board, [
          { board: 'Bloomity', errors: 2 },
          { board: 'FrostBase', errors: 2 },
          { board: '(bez tablicy)', errors: 1 },
     ]);
     assert.deepEqual(report.by_tool.find((t) => t.tool === 'create_task'), { tool: 'create_task', errors: 1, ok_writes: 1, error_rate: 0.5 });
});

test('the psql statement returns the same period as one JSON document', async () => {
     const db = getDb();
     const seb = await createUser();
     await db.mcp_audit_log.create({ data: { user_id: seb.id, tool: 'move_task', args: {}, outcome: 'error', message: 'x' } });
     const sql = mcpErrorDataPsql(7).split('\n').filter((l) => !/^(BEGIN|ROLLBACK)/.test(l)).join('\n').replace(/;\s*$/, '');
     const [res] = await db.$queryRawUnsafe<Array<{ json_build_object: { errors: unknown[]; totals: unknown[] } }>>(sql);
     assert.equal(res.json_build_object.errors.length, 1);
     assert.deepEqual(res.json_build_object.totals, [{ tool: 'move_task', errors: 1, ok_writes: 0 }]);
});
