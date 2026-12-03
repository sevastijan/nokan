/**
 * Calendar procedures.
 *
 * @module tests/db/calendar
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, createBoard, createTask, getDb } from './harness';

useTestDatabase();

test('calendar: user boards, columns, tasks overlapping a range, team_boards members', async () => {
     const me = await createUser({ name: 'Me' });
     const boss = await createUser();
     const mine = await createBoard(me, { title: 'Mine', columns: ['A', 'B'] });
     const shared = await createBoard(boss, { title: 'Shared', members: [me] });
     await createBoard(boss, { title: 'Hidden' });
     assert.deepEqual((await call<any[]>('calendarGetUserBoards', me.id, me)).map((b) => b.title).sort(), ['Mine', 'Shared']);
     await expectStatus(call('calendarGetUserBoards', boss.id, me), 403);

     assert.deepEqual((await call<any[]>('calendarGetColumnsByBoardId', mine.id, me)).map((c) => c.title), ['A', 'B']);

     await getDb().priorities.create({ data: { id: 'high', label: 'High', color: '#f00' } });
     await createTask(mine.id, mine.columnIds[0], { title: 'in', start_date: new Date('2026-12-01'), end_date: new Date('2026-12-10'), user_id: me.id, priority: 'high' });
     await createTask(mine.id, mine.columnIds[0], { title: 'open', start_date: new Date('2026-11-01') });
     await createTask(mine.id, mine.columnIds[0], { title: 'before', start_date: new Date('2026-11-01'), end_date: new Date('2026-11-05') });
     await createTask(mine.id, mine.columnIds[0], { title: 'after', start_date: new Date('2027-01-05') });
     const hidden = await createBoard(boss);
     await createTask(hidden.id, hidden.columnIds[0], { title: 'secret', start_date: new Date('2026-12-02') });

     const tasks = await call<any[]>('calendarGetTasksByBoardsAndDate', { boardIds: [mine.id, shared.id, hidden.id], start: '2026-12-01', end: '2026-12-31' }, me);
     assert.deepEqual(tasks.map((t) => t.title).sort(), ['in', 'open']);
     const t = tasks.find((x) => x.title === 'in');
     assert.equal(t.start_date, '2026-12-01');
     assert.equal(t.board_title, 'Mine');
     assert.equal(t.priority_label, 'High');
     assert.equal(t.assignee.name, 'Me');

     const team = await getDb().teams.create({ data: { name: 'Linked', owner_id: boss.id, team_members: { create: [{ user_id: boss.id }] } } });
     await getDb().team_boards.create({ data: { team_id: team.id, board_id: shared.id } });
     assert.deepEqual((await call<any[]>('calendarGetTeamMembersByBoardId', shared.id, me)).map((u) => u.id), [boss.id]);
     await expectStatus(call('calendarGetColumnsByBoardId', hidden.id, me), 404);
});
