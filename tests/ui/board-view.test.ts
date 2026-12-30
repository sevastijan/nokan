import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatHours, getWaitingIds, insertTask, splitColumn, taskDue } from '../../src/lib/board-view';
import type { Column, Task } from '../../src/app/types/globalTypes';

const task = (id: string, extra: Partial<Task> = {}) => ({ id, title: id, board_id: 'b', ...extra }) as Task;
const column = (id: string, title: string, tasks: Task[]) => ({ id, title, boardId: 'b', order: 0, tasks }) as unknown as Column;

test('waiting cards follow the rule of the queue: unassigned or mine, with a result to accept', () => {
     const columns = [
          column('p', 'In Progress', [
               task('ready', { agent_autonomy: 'approval', agent_output_url: 'https://pr' }),
               task('working', { agent_autonomy: 'approval' }),
               task('someone', { agent_autonomy: 'approval', agent_output_url: 'https://pr', user_id: 'martin' }),
          ]),
          column('d', 'Done', [task('old', { agent_autonomy: 'approval', agent_output_url: 'https://pr' })]),
     ];
     assert.deepEqual([...getWaitingIds(columns, 'b', 'me')], ['ready']);
});

test('a column is split by who has the next move', () => {
     const progress = column('p', 'W toku', [task('agent'), task('mine', { user_id: 'me' }), task('ready'), task('his', { user_id: 'martin' })]);
     assert.deepEqual(
          splitColumn(progress, new Set(['ready']), 'me').map((p) => [p.title, p.tasks.map((t) => t.id)]),
          [
               ['Czeka na Ciebie', ['ready']],
               ['Dla Ciebie', ['mine']],
               ['U innych osób', ['his']],
               ['Agenci pracują', ['agent']],
          ],
     );
     assert.equal(splitColumn(column('q', 'To Do', [task('a')]), new Set(), 'me')[0].title, 'Dla agentów');
     assert.deepEqual(splitColumn(column('d', 'Done', [task('a'), task('b', { user_id: 'me' })]), new Set(), 'me').map((p) => p.title), [null]);
     assert.deepEqual(splitColumn(column('q', 'To Do', []), new Set(), 'me'), []);
});

test('a dropped card lands next to the cards seen around it, also when others are hidden', () => {
     const [a, hidden, b, c, moved] = ['a', 'hidden', 'b', 'c', 'moved'].map((id) => task(id));
     const ids = (list: Task[]) => list.map((t) => t.id);
     assert.deepEqual(ids(insertTask([a, hidden, b, c], [a, b, c], moved, 1)), ['a', 'hidden', 'moved', 'b', 'c']);
     assert.deepEqual(ids(insertTask([a, hidden, b, c], [a, b], moved, 2)), ['a', 'hidden', 'b', 'moved', 'c']);
     assert.deepEqual(ids(insertTask([hidden], [], moved, 0)), ['hidden', 'moved']);
     assert.deepEqual(ids(insertTask([], [], moved, 0)), ['moved']);
});

test('hours and dates read in Polish; a finished card is never late', () => {
     const now = new Date('2026-12-30T12:00');
     assert.equal(formatHours(2.5), '2,5 h');
     assert.equal(formatHours(null), '');
     assert.equal(taskDue(task('a', { due_date: '2026-12-08' }), now)?.late, true);
     assert.equal(taskDue(task('a', { due_date: '2026-12-08', completed: true }), now)?.late, false);
     assert.equal(taskDue(task('a'), now), null);
});
