/**
 * Calendar layout and dates.
 *
 * @module tests/ui/calendar-view
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gridHours, itemsByDay, movePeriod, moveTaskDates, periodTitle, placeSteps, taskDays, visibleDays } from '@/lib/calendar-view';
import { dayKey } from '@/lib/today-queue';

const deal = (id: string, at: string | null, stage = 'lead') => ({ id, title: id, stage, next_step_at: at ? new Date(at).toISOString() : null }) as any;
const task = (id: string, fields: object) => ({ id, title: id, ...fields }) as any;

test('periods: a week from Monday, a month in whole weeks, titles', () => {
     const day = new Date(2026, 11, 30);
     assert.deepEqual(visibleDays('week', day).map(dayKey).filter((_, i) => i % 6 === 0), ['2026-12-28', '2027-01-03']);
     assert.equal(visibleDays('month', day).length, 35);
     assert.equal(periodTitle('week', day), '28 grudnia do 3 stycznia');
     assert.equal(periodTitle('week', new Date(2026, 11, 9)), '7 do 13 grudnia');
     assert.equal(periodTitle('month', day), 'Grudzień 2026');
     assert.equal(dayKey(movePeriod('month', new Date(2027, 0, 31), 1)), '2027-02-28');
});

test('taskDays: range, deadline, start only, long range on its last day', () => {
     assert.deepEqual(taskDays({ start_date: '2026-12-30', end_date: '2027-01-01' }), ['2026-12-30', '2026-12-31', '2027-01-01']);
     assert.deepEqual(taskDays({ start_date: '2026-12-01', due_date: '2026-12-05' }), ['2026-12-05']);
     assert.deepEqual(taskDays({ start_date: '2026-12-01' }), ['2026-12-01']);
     assert.deepEqual(taskDays({ start_date: '2026-12-01', end_date: '2026-12-20' }), ['2026-12-20']);
     assert.deepEqual(taskDays({}), []);
});

test('itemsByDay: leads first, closed leads and stories skipped, finished tasks last', () => {
     const map = itemsByDay(
          [task('a', { due_date: '2026-12-30', completed: true }), task('b', { due_date: '2026-12-30' }), task('s', { due_date: '2026-12-30', type: 'story' })],
          [deal('late', '2026-12-30T15:00'), deal('early', '2026-12-30T09:00'), deal('lost', '2026-12-30T09:00', 'lost'), deal('none', null)],
     );
     assert.deepEqual(map.get('2026-12-30')?.map((i) => i.id), ['lead:early', 'lead:late', 'task:b', 'task:a']);
});

test('placeSteps: overlapping steps share the width, hours stretch', () => {
     const items = itemsByDay([], [deal('a', '2026-12-30T09:00'), deal('b', '2026-12-30T09:15'), deal('c', '2026-12-30T09:30'), deal('d', '2026-12-30T20:00')]).get('2026-12-30')!;
     const placed = placeSteps(items);
     assert.deepEqual(placed.map((s) => [s.lane, s.lanes]), [[0, 2], [1, 2], [0, 2], [0, 1]]);
     assert.deepEqual(gridHours(placed), { from: 8, to: 21 });
     assert.deepEqual(gridHours([]), { from: 8, to: 18 });
});

test('moveTaskDates: keeps the length and only the fields in use', () => {
     assert.deepEqual(moveTaskDates({ start_date: '2026-12-28', end_date: '2026-12-30' }, '2027-01-04'), { start_date: '2027-01-02', end_date: '2027-01-04' });
     assert.deepEqual(moveTaskDates({ due_date: '2026-12-30' }, '2027-01-04'), { due_date: '2027-01-04' });
});
