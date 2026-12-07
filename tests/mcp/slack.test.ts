/**
 * Tests of the Slack payloads built for changes made through MCP (pure, no
 * database; the sender and the tools are covered in tests/db/slack.test.ts).
 * Run: npm run test:mcp
 *
 * @module tests/mcp/slack
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commentAdded, MCP_TAG, taskCreated, taskMoved, taskUpdated } from '../../src/app/lib/mcp/notifications';
import type { TaskView } from '../../src/app/lib/mcp/repository';

/**
 * @param overrides - Fields to change
 * @returns Task view fixture
 */
function task(overrides: Partial<TaskView> = {}): TaskView {
     return {
          id: 't1',
          key: 'HW-1',
          url: 'https://nokan.nkdlab.space/t/HW-1',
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
