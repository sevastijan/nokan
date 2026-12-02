/**
 * Tests of Slack notifications for changes made through MCP and the shared
 * server-side sender.
 * Run: npm run test:mcp
 *
 * @module tests/mcp/slack
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sendSlackNotification } from '../../src/app/lib/slack/sendSlackNotification';
import { commentAdded, MCP_TAG, taskCreated, taskMoved, taskUpdated } from '../../src/app/lib/mcp/notifications';
import { NokanRepository, type TaskView } from '../../src/app/lib/mcp/repository';
import { createTask, moveTask, addComment, updateTask } from '../../src/app/lib/mcp/tools/tasks';
import type { McpContext } from '../../src/app/lib/mcp/tool';
import type { SlackNotificationPayload } from '../../src/app/types/slackTypes';
import { FakeSupabase } from './fake-supabase';

/**
 * @param overrides - Fields to change
 * @returns Task view fixture
 */
function task(overrides: Partial<TaskView> = {}): TaskView {
     return {
          id: 't1',
          title: 'Landing FAQ',
          description: null,
          board: { id: 'b1', title: 'HeyWesele' },
          column: { id: 'c2', title: 'In Progress' },
          status: null,
          priority: 'High',
          assignee: null,
          completed: false,
          due_date: null,
          parent_id: null,
          created_at: '',
          updated_at: '',
          ...overrides,
     };
}

test('payloads are tagged as agent changes and typed like UI changes', () => {
     assert.equal(taskCreated(task(), 'u1').changeType, 'task_created');
     assert.equal(taskCreated(task({ parent_id: 'p1' }), 'u1').changeType, 'subtask');
     const moved = taskMoved(task(), 'u1', 'To Do');
     assert.equal(moved.changeType, 'status');
     assert.match(moved.details!, /To Do → In Progress/);
     assert.ok(moved.details!.includes(MCP_TAG));
     assert.equal(commentAdded(task(), 'u1', 'Gotowe, PR #12').changeType, 'comment');
     assert.equal(commentAdded(task(), 'u1', 'x'.repeat(500)).details!.length < 340, true);
});

test('update produces one notification per kind of change; agent fields collapse into one', () => {
     const types = taskUpdated(task(), { priority: 'High', due_date: '2026-12-10', agent_goal: 'x', agent_output_url: 'https://github.com/pr/1', estimate_hours: 2 }, 'u1').map(
          (p) => p.changeType
     );
     assert.deepEqual(types, ['priority', 'due_date', 'description']);
     assert.deepEqual(taskUpdated(task(), {}, 'u1'), []);
     const output = taskUpdated(task(), { agent_output_url: 'https://github.com/pr/1' }, 'u1')[0];
     assert.match(output.details!, /dodał\(a\) wynik pracy: https:\/\/github.com\/pr\/1/);
});

/**
 * @returns Fake database with one board that has an active Slack integration
 */
function seedSlack(): FakeSupabase {
     return new FakeSupabase({
          slack_integrations: [{ id: 'si1', board_id: 'b1', active: true, access_token: 'xoxb-test', channel_id: 'C1' }],
          boards: [{ id: 'b1', title: 'HeyWesele', user_id: 'seb' }],
          users: [{ id: '11111111-1111-1111-1111-111111111111', name: 'Seb', custom_name: null }],
     });
}

/**
 * @param reply - Slack API reply
 * @returns Fake fetch recording request bodies
 */
function fakeFetch(reply: { ok: boolean; error?: string }) {
     const calls: Array<Record<string, unknown>> = [];
     const impl = (async (_url: string, init: { body: string }) => {
          calls.push(JSON.parse(init.body));
          return { json: async () => reply };
     }) as unknown as typeof fetch;
     return { impl, calls };
}

test('sender posts to the board channel with the author name resolved', async () => {
     const db = seedSlack();
     const { impl, calls } = fakeFetch({ ok: true });
     const payload: SlackNotificationPayload = { boardId: 'b1', taskId: 't1', taskTitle: 'Landing FAQ', changeType: 'comment', changedBy: '11111111-1111-1111-1111-111111111111', details: '<p>Gotowe</p>' };
     assert.deepEqual(await sendSlackNotification(db as never, payload, impl), { sent: true });
     assert.equal(calls[0].channel, 'C1');
     const text = JSON.stringify(calls[0].blocks);
     assert.ok(text.includes('by Seb'));
     assert.ok(text.includes('Gotowe') && !text.includes('<p>'));
});

test('sender skips boards without integration and keeps non-UUID authors verbatim', async () => {
     const db = seedSlack();
     const { impl, calls } = fakeFetch({ ok: true });
     assert.deepEqual(await sendSlackNotification(db as never, { boardId: 'b2', taskId: 't', taskTitle: 'x', changeType: 'status', changedBy: 'API' }, impl), { sent: false, reason: 'no_integration' });
     assert.equal(calls.length, 0);
     await sendSlackNotification(db as never, { boardId: 'b1', taskId: 't', taskTitle: 'x', changeType: 'comment', changedBy: 'ola@example.com', details: 'hi' }, impl);
     assert.ok(JSON.stringify(calls[0].blocks).includes('by ola@example.com'));
});

test('revoked Slack token deactivates the integration', async () => {
     const db = seedSlack();
     const { impl } = fakeFetch({ ok: false, error: 'token_revoked' });
     const result = await sendSlackNotification(db as never, { boardId: 'b1', taskId: 't', taskTitle: 'x', changeType: 'status', changedBy: 'API' }, impl);
     assert.deepEqual(result, { sent: false, reason: 'deactivated' });
     assert.equal(db.tables.slack_integrations[0].active, false);
});

test('MCP write tools notify; a no-op move does not', async () => {
     const db = new FakeSupabase({
          users: [{ id: 'seb', email: 'seb@example.com', name: 'Seb' }],
          boards: [{ id: 'b1', title: 'HeyWesele', user_id: 'seb' }],
          teams: [],
          team_members: [],
          team_boards: [],
          columns: [
               { id: 'c1', board_id: 'b1', title: 'To Do', order: 0 },
               { id: 'c2', board_id: 'b1', title: 'In Progress', order: 1 },
          ],
          statuses: [],
          priorities: [{ id: 'p1', label: 'High' }],
          tasks: [],
          task_comments: [],
     });
     const sent: SlackNotificationPayload[] = [];
     const ctx: McpContext = {
          user: { id: 'seb', email: 'seb@example.com', name: 'Seb' },
          clientId: 'c',
          requestId: 'r',
          repo: new NokanRepository(db as never, 'seb'),
          audit: async () => {},
          notify: async (p) => {
               sent.push(p);
          },
     };
     const created = await createTask.execute({ board_id: '00000000-0000-0000-0000-000000000000', title: 'x' }, ctx);
     assert.equal(created.isError, true, 'inaccessible board: no notification');
     assert.equal(sent.length, 0);

     db.tables.boards[0].id = '00000000-0000-0000-0000-0000000000b1';
     for (const c of db.tables.columns) c.board_id = '00000000-0000-0000-0000-0000000000b1';
     ctx.repo = new NokanRepository(db as never, 'seb');

     const res = await createTask.execute({ board_id: '00000000-0000-0000-0000-0000000000b1', title: 'Landing FAQ' }, ctx);
     const taskId = (res.structuredContent as { task: TaskView }).task.id;
     assert.equal(sent.at(-1)?.changeType, 'task_created');

     await moveTask.execute({ task_id: taskId, column_title: 'To Do' }, ctx);
     assert.equal(sent.length, 1, 'same column: no notification');

     await moveTask.execute({ task_id: taskId, column_title: 'In Progress' }, ctx);
     assert.equal(sent.at(-1)?.changeType, 'status');

     await updateTask.execute({ task_id: taskId, priority: 'High' }, ctx);
     assert.equal(sent.at(-1)?.changeType, 'priority');

     await addComment.execute({ task_id: taskId, content: 'Gotowe' }, ctx);
     assert.equal(sent.at(-1)?.changeType, 'comment');
     assert.equal(sent.length, 4);
});
