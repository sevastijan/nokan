import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { CrmDeal } from '../../src/app/types/crmTypes';
import { buildTodayQueue, countQueue, getAgentWork, nextItemId, type QueueTask } from '../../src/lib/today-queue';

const now = new Date(2026, 11, 30, 14, 0);
const columns = [
     { id: 'p1', board_id: 'b1', title: 'W toku', order: 0 },
     { id: 'r1', board_id: 'b1', title: 'Do akceptacji', order: 1 },
     { id: 'd1', board_id: 'b1', title: 'Gotowe', order: 2 },
     { id: 'r2', board_id: 'b2', title: 'QA', order: 0 },
];
const boardTitles = { b1: 'Nokan', b2: 'FrostBase' };

/** Builds an open task. */
function task(id: string, extra: Partial<QueueTask> = {}): QueueTask {
     return { id, key: id.toUpperCase(), title: `Zadanie ${id}`, board_id: 'b1', column_id: 'p1', completed: false, updated_at: '2026-12-30T08:00:00Z', due_date: null, ...extra };
}
const lead = { id: 'l', title: 'Klima', company_id: 'c', stage: 'lead', value: 0, value_max: 0, currency: 'PLN', probability: 10, created_at: new Date(2026, 11, 30, 13).toISOString(), next_step_at: new Date(2026, 11, 30, 13).toISOString() } as CrmDeal;

test('order: leads, approvals by product (largest first), own tasks', () => {
     const tasks = [
          task('a', { column_id: 'r1' }),
          task('b', { column_id: 'r2', board_id: 'b2' }),
          task('c', { column_id: 'r2', board_id: 'b2' }),
          task('mine', { user_id: 'me', due_date: '2026-12-29' }),
          task('later', { user_id: 'me', due_date: '2027-01-02' }),
          task('other', { user_id: 'someone', due_date: '2026-12-30' }),
          task('done', { user_id: 'me', due_date: '2026-12-29', column_id: 'd1' }),
          task('others-review', { user_id: 'someone', column_id: 'r1' }),
     ];
     const groups = buildTodayQueue({ deals: [lead], columns, tasks, boardTitles, userId: 'me', now });
     assert.deepEqual(groups.map((g) => [g.title, g.items.map((i) => i.id)]), [
          ['Oddzwoń', ['lead:l']],
          ['Zaakceptuj, FrostBase', ['approval:b', 'approval:c']],
          ['Zaakceptuj, Nokan', ['approval:a']],
          ['Zrób sam', ['self:mine']],
     ]);
     assert.deepEqual(countQueue(groups), { all: 5, lead: 1, approval: 3, self: 1 });
     assert.equal(groups[3].items[0].late, true);
});

test('60 waiting decisions are all in the queue and counted', () => {
     const tasks = Array.from({ length: 60 }, (_, i) => task(`t${i}`, { column_id: 'r1' }));
     const groups = buildTodayQueue({ deals: [], columns, tasks, boardTitles, userId: 'me', now });
     assert.equal(groups[0].items.length, 60);
     assert.equal(countQueue(groups).approval, 60);
});

test('a snoozed task comes back on its day', () => {
     const build = (day: string) => countQueue(buildTodayQueue({ deals: [], columns, tasks: [task('a', { column_id: 'r1', snoozed_until: day })], boardTitles, userId: 'me', now })).all;
     assert.equal(build('2026-12-31'), 0);
     assert.equal(build('2026-12-30'), 1);
});

test('empty queue has no groups', () => {
     assert.deepEqual(buildTodayQueue({ deals: [], columns, tasks: [], boardTitles, userId: 'me', now }), []);
});

test('selection moves to the next item, then to the previous one', () => {
     const items = buildTodayQueue({ deals: [], columns, tasks: [task('a', { column_id: 'r1' }), task('b', { column_id: 'r1' })], boardTitles, userId: 'me', now })[0].items;
     assert.equal(nextItemId(items, items[0].id), items[1].id);
     assert.equal(nextItemId(items, items[1].id), items[0].id);
     assert.equal(nextItemId([items[0]], items[0].id), null);
});

test('agent work leaves out assigned and waiting tasks', () => {
     const tasks = [task('a'), task('b', { user_id: 'x' }), task('c'), task('d', { column_id: 'd1' })];
     assert.deepEqual(getAgentWork(columns, tasks, new Set(['c'])).map((t) => t.id), ['a']);
});
