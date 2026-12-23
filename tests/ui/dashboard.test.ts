import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findColumn, getAwaitingApproval, getColumnRole, getPersonalStats, getProjectProgress, getRecentActivity, getTodayTasks } from '../../src/lib/dashboard';

const columns = [
     { id: 'q', board_id: 'b1', title: 'Kolejka', order: 0 },
     { id: 'p', board_id: 'b1', title: 'W toku', order: 1 },
     { id: 'r', board_id: 'b1', title: 'Do akceptacji', order: 2 },
     { id: 'd', board_id: 'b1', title: 'Gotowe', order: 3 },
     { id: 'x', board_id: 'b2', title: 'Ready for testing', order: 0 },
];

const tasks = [
     { id: '1', title: 'A', board_id: 'b1', column_id: 'r', completed: false, updated_at: '2026-12-02T10:00:00Z' },
     { id: '2', title: 'B', board_id: 'b1', column_id: 'p', completed: false, updated_at: '2026-12-03T09:00:00Z', agent_autonomy: 'approval', agent_output_url: 'https://pr' },
     { id: '3', title: 'C', board_id: 'b1', column_id: 'd', completed: false, updated_at: '2026-12-01T09:00:00Z' },
     { id: '4', title: 'D', board_id: 'b1', column_id: 'q', completed: true, updated_at: '2026-12-03T11:00:00Z' },
     { id: '5', title: 'E', board_id: 'b2', column_id: 'x', completed: false, updated_at: null },
];

test('column roles from Polish and English names', () => {
     assert.equal(getColumnRole('Do akceptacji'), 'review');
     assert.equal(getColumnRole('Ready for testing'), 'review');
     assert.equal(getColumnRole('In Progress'), 'progress');
     assert.equal(getColumnRole('Gotowe'), 'done');
     assert.equal(getColumnRole('Backlog'), 'queue');
     assert.equal(getColumnRole('Pomysły'), 'other');
     assert.equal(findColumn(columns, 'b1', 'done')?.id, 'd');
     assert.equal(findColumn(columns, 'b2', 'done'), undefined);
});

test('awaiting approval: review columns and agent results, newest first', () => {
     assert.deepEqual(getAwaitingApproval(columns, tasks).map((t) => t.id), ['2', '1', '5']);
});

const review = { title: 'T', board_id: 'b1', column_id: 'r', completed: false, updated_at: '2026-12-02T10:00:00Z' };
const agentResult = { title: 'T', board_id: 'b1', column_id: 'p', completed: false, updated_at: '2026-12-02T10:00:00Z', agent_autonomy: 'approval', agent_output_url: 'https://pr' };

test('awaiting approval: review-column tasks assigned to someone else are skipped', () => {
     const assigned = [
          { ...review, id: 'mine', user_id: 'me' },
          { ...review, id: 'theirs', user_id: 'martin' },
          { ...review, id: 'free', user_id: null },
     ];
     assert.deepEqual(getAwaitingApproval(columns, assigned, 'me').map((t) => t.id).sort(), ['free', 'mine']);
     assert.deepEqual(getAwaitingApproval(columns, assigned, 'martin').map((t) => t.id).sort(), ['free', 'theirs']);
});

test('awaiting approval: agent results assigned to someone else are skipped', () => {
     const assigned = [
          { ...agentResult, id: 'mine', user_id: 'me' },
          { ...agentResult, id: 'theirs', user_id: 'martin' },
          { ...agentResult, id: 'free', user_id: null },
     ];
     assert.deepEqual(getAwaitingApproval(columns, assigned, 'me').map((t) => t.id).sort(), ['free', 'mine']);
});

test('awaiting approval: without a known user no assigned task is listed', () => {
     const assigned = [
          { ...review, id: 'mine', user_id: 'me' },
          { ...agentResult, id: 'theirs', user_id: 'martin' },
          { ...review, id: 'free', user_id: null },
          { ...agentResult, id: 'unset' },
     ];
     for (const userId of [undefined, null, '']) {
          assert.deepEqual(getAwaitingApproval(columns, assigned, userId).map((t) => t.id).sort(), ['free', 'unset']);
     }
});

test('awaiting approval: people assigned in the task view decide over the person set on the task', () => {
     const assigned = [
          // Created by me in the app (author kept on the task), assigned to Martin in the task view.
          { ...review, id: 'mine-given-away', user_id: 'me', collaborator_ids: ['martin'] },
          { ...review, id: 'shared', user_id: 'martin', collaborator_ids: ['me', 'martin'] },
          { ...review, id: 'only-view', user_id: null, collaborator_ids: ['martin'] },
          { ...agentResult, id: 'agent-view', collaborator_ids: ['martin'] },
          { ...review, id: 'free', user_id: null, collaborator_ids: [] },
     ];
     assert.deepEqual(getAwaitingApproval(columns, assigned, 'me').map((t) => t.id).sort(), ['free', 'shared']);
     assert.deepEqual(getAwaitingApproval(columns, assigned, 'martin').map((t) => t.id).sort(), ['agent-view', 'free', 'mine-given-away', 'only-view', 'shared']);
     assert.deepEqual(getAwaitingApproval(columns, assigned, undefined).map((t) => t.id), ['free']);
});

test('project progress counts completed and done-column tasks', () => {
     const progress = getProjectProgress(columns, tasks);
     assert.deepEqual(progress.get('b1'), { total: 4, done: 2 });
     assert.deepEqual(progress.get('b2'), { total: 1, done: 0 });
});

test('recent activity skips tasks without updates', () => {
     assert.deepEqual(getRecentActivity(tasks, 3).map((t) => t.id), ['4', '2', '1']);
});

test('today list and personal stats', () => {
     const now = new Date(2026, 11, 3, 10, 0);
     const mine = [
          { id: 'a', completed: false, due_date: '2026-12-03' },
          { id: 'b', completed: false, due_date: '2026-12-01' },
          { id: 'c', completed: false, due_date: '2026-12-10' },
          { id: 'd', completed: false, due_date: null },
          { id: 'e', completed: true, due_date: '2026-12-02', updated_at: '2026-11-30T10:00:00Z' },
          { id: 'f', completed: true, updated_at: '2026-11-20T10:00:00Z' },
     ];
     assert.deepEqual(getTodayTasks(mine, now, 2).map((t) => t.id), ['b', 'a']);
     assert.deepEqual(getTodayTasks(mine, now, 3).map((t) => t.id), ['b', 'a', 'c']);
     assert.deepEqual(getPersonalStats(mine, now), { dueToday: 1, overdue: 1, doneThisWeek: 1 });
});
