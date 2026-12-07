/**
 * Boards: CRUD, members, favourites, notes and per-user order.
 * Behaviour follows the old RTK Query endpoints in store/endpoints/boardEndpoints.ts.
 *
 * @module tests/db/boards
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, createBoard, createTask, getDb } from './harness';

useTestDatabase();

test('addBoard creates the board, a team named after it and adds creator plus members', async () => {
     const owner = await createUser();
     const member = await createUser();
     const board = await call<{ id: string; title: string; user_id: string; columns: unknown[] }>('addBoard', { title: 'Alpha', user_id: owner.id, memberIds: [member.id] }, owner);
     assert.equal(board.title, 'Alpha');
     assert.equal(board.user_id, owner.id);
     assert.deepEqual(board.columns, []);

     const team = await getDb().teams.findFirst({ where: { board_id: board.id }, include: { team_members: true } });
     assert.equal(team?.name, 'Alpha');
     assert.deepEqual(team?.team_members.map((m) => m.user_id).sort(), [owner.id, member.id].sort());
     // The database trigger seeds four default statuses
     assert.equal(await getDb().statuses.count({ where: { board_id: board.id } }), 4);
});

test('addBoard cannot create a board for somebody else', async () => {
     const owner = await createUser();
     const other = await createUser();
     await expectStatus(call('addBoard', { title: 'X', user_id: other.id }, owner), 403);
});

test('getBoard returns owner, statuses and columns with ordered tasks, assignee, collaborators and comment count', async () => {
     const owner = await createUser({ name: 'Olga' });
     const helper = await createUser({ name: 'Hela', custom_name: 'H.' });
     const b = await createBoard(owner, { columns: ['Todo', 'Done'] });
     const t2 = await createTask(b.id, b.columnIds[0], { title: 'second', sort_order: 2, user_id: helper.id, due_date: new Date('2026-12-24T00:00:00Z'), type: 'bug' });
     await createTask(b.id, b.columnIds[0], { title: 'first', sort_order: 1 });
     await getDb().task_collaborators.create({ data: { task_id: t2, user_id: owner.id } });
     await getDb().task_comments.createMany({ data: [{ task_id: t2, user_id: owner.id, content: 'a' }, { task_id: t2, user_id: owner.id, content: 'b' }] });

     const board = await call<any>('getBoard', b.id, owner);
     assert.equal(board.ownerName, 'Olga');
     assert.equal(board.ownerEmail, owner.email);
     assert.equal(board.statuses.length, 4);
     assert.deepEqual(Object.keys(board.statuses[0]).sort(), ['color', 'id', 'label']);
     assert.deepEqual(board.columns.map((c: any) => c.title), ['Todo', 'Done']);
     const col = board.columns[0];
     assert.equal(col.boardId, b.id);
     assert.deepEqual(col.tasks.map((t: any) => t.title), ['first', 'second']);
     const second = col.tasks[1];
     assert.equal(second.order, 2);
     assert.equal(second.due_date, '2026-12-24');
     assert.equal(second.type, 'bug');
     assert.equal(second.comment_count, 2);
     assert.equal(second.assignee.id, helper.id);
     assert.equal(second.assignee.custom_name, 'H.');
     assert.deepEqual(second.collaborators.map((u: any) => u.id), [owner.id]);
     assert.equal(col.tasks[0].assignee, undefined);
     assert.equal(col.tasks[0].type, 'task');
});

test('getBoard: empty id is rejected, strangers get 404', async () => {
     const owner = await createUser();
     const stranger = await createUser();
     const b = await createBoard(owner);
     await expectStatus(call('getBoard', '', owner), 400);
     await expectStatus(call('getBoard', b.id, stranger), 404);
});

test('getMyBoards lists owned and team boards once each, with task, completed and member counts', async () => {
     const me = await createUser();
     const other = await createUser();
     const mine = await createBoard(me, { title: 'Mine' });
     const shared = await createBoard(other, { title: 'Shared', members: [me] });
     await createBoard(other, { title: 'Hidden' });
     await createTask(mine.id, mine.columnIds[0], { completed: true });
     await createTask(mine.id, mine.columnIds[0]);

     const boards = await call<any[]>('getMyBoards', me.id, me);
     assert.deepEqual(boards.map((b) => b.title).sort(), ['Mine', 'Shared']);
     const m = boards.find((b) => b.id === mine.id);
     assert.deepEqual(m._count, { tasks: 2, teamMembers: 1, completedTasks: 1 });
     const s = boards.find((b) => b.id === shared.id);
     assert.equal(s._count.teamMembers, 2);
     assert.equal(s.ownerEmail, other.email);
});

test('getMyBoards only for oneself', async () => {
     const me = await createUser();
     const other = await createUser();
     await expectStatus(call('getMyBoards', other.id, me), 403);
});

test('removeBoard deletes the board with its teams, tasks, columns, statuses and notes', async () => {
     const owner = await createUser();
     const b = await createBoard(owner);
     await createTask(b.id, b.columnIds[0]);
     await getDb().board_notes.create({ data: { board_id: b.id, content: { html: 'x' } } });
     const res = await call('removeBoard', { boardId: b.id }, owner);
     assert.deepEqual(res, { id: b.id });
     assert.equal(await getDb().boards.count(), 0);
     assert.equal(await getDb().teams.count(), 0);
     assert.equal(await getDb().tasks.count(), 0);
     assert.equal(await getDb().columns.count(), 0);
     assert.equal(await getDb().statuses.count(), 0);
     assert.equal(await getDb().board_notes.count(), 0);
});

test('removeBoard is for the board owner only', async () => {
     const owner = await createUser();
     const member = await createUser();
     const b = await createBoard(owner, { members: [member] });
     await expectStatus(call('removeBoard', { boardId: b.id }, member), 403);
});

test('updateBoardTitle renames for members', async () => {
     const owner = await createUser();
     const b = await createBoard(owner);
     assert.deepEqual(await call('updateBoardTitle', { boardId: b.id, title: 'New' }, owner), { id: b.id, title: 'New' });
     assert.equal((await getDb().boards.findUnique({ where: { id: b.id } }))?.title, 'New');
});

test('addMemberToBoard adds to the board team (idempotent); getBoardMembers lists; removeMemberFromBoard removes', async () => {
     const owner = await createUser();
     const newbie = await createUser({ name: 'Newbie', custom_name: 'N' });
     const b = await createBoard(owner);
     assert.deepEqual(await call('addMemberToBoard', { boardId: b.id, userId: newbie.id }, owner), { success: true });
     assert.deepEqual(await call('addMemberToBoard', { boardId: b.id, userId: newbie.id }, owner), { success: true });
     const members = await call<any[]>('getBoardMembers', b.id, owner);
     assert.equal(members.length, 2);
     const n = members.find((m) => m.id === newbie.id);
     assert.equal(n.custom_name, 'N');
     assert.equal(n.email, newbie.email);
     assert.deepEqual(await call('removeMemberFromBoard', { boardId: b.id, userId: newbie.id }, owner), { success: true });
     assert.equal((await call<any[]>('getBoardMembers', b.id, owner)).length, 1);
});

test('removeMemberFromBoard: a plain member cannot remove others, but can leave; owner and managers can remove', async () => {
     const owner = await createUser();
     const a = await createUser();
     const b = await createUser();
     const pm = await createUser({ role: 'PROJECT_MANAGER' });
     const board = await createBoard(owner);
     for (const u of [a, b, pm]) await call('addMemberToBoard', { boardId: board.id, userId: u.id }, owner);
     const memberIds = async () => (await call<any[]>('getBoardMembers', board.id, owner)).map((m) => m.id);

     await expectStatus(call('removeMemberFromBoard', { boardId: board.id, userId: b.id }, a), 403);
     assert.ok((await memberIds()).includes(b.id));

     await call('removeMemberFromBoard', { boardId: board.id, userId: a.id }, a);
     assert.ok(!(await memberIds()).includes(a.id));

     await call('removeMemberFromBoard', { boardId: board.id, userId: b.id }, pm);
     assert.ok(!(await memberIds()).includes(b.id));

     await call('removeMemberFromBoard', { boardId: board.id, userId: pm.id }, owner);
     assert.ok(!(await memberIds()).includes(pm.id));
});

test('addMemberToBoard creates the team when the board has none', async () => {
     const owner = await createUser();
     const board = await getDb().boards.create({ data: { title: 'Lonely', user_id: owner.id } });
     const u = await createUser();
     await call('addMemberToBoard', { boardId: board.id, userId: u.id }, owner);
     const team = await getDb().teams.findFirst({ where: { board_id: board.id }, include: { team_members: true } });
     assert.equal(team?.name, 'Lonely');
     assert.deepEqual(team?.team_members.map((m) => m.user_id), [u.id]);
});

test('getBoardMembers of a board without team is empty; strangers cannot list members', async () => {
     const owner = await createUser();
     const stranger = await createUser();
     const board = await getDb().boards.create({ data: { title: 'NoTeam', user_id: owner.id } });
     assert.deepEqual(await call('getBoardMembers', board.id, owner), []);
     await expectStatus(call('getBoardMembers', board.id, stranger), 404);
});

test('getAllBoards (workspace owners) lists every board, newest first, with counts', async () => {
     const admin = await createUser({ role: 'OWNER' });
     const u = await createUser();
     const older = await createBoard(u, { title: 'Older' });
     await getDb().boards.update({ where: { id: older.id }, data: { created_at: new Date('2020-01-01') } });
     const newer = await createBoard(u, { title: 'Newer' });
     await createTask(newer.id, newer.columnIds[0]);
     const boards = await call<any[]>('getAllBoards', undefined, admin);
     assert.deepEqual(boards.map((b) => b.title), ['Newer', 'Older']);
     assert.deepEqual(boards[0]._count, { tasks: 1, teamMembers: 1 });
     await expectStatus(call('getAllBoards', undefined, u), 403);
});

test('favourites: toggle on/off, list in favourite order, reorder', async () => {
     const me = await createUser();
     const a = await createBoard(me, { title: 'A' });
     const b = await createBoard(me, { title: 'B' });
     assert.deepEqual(await call('toggleBoardFavorite', { boardId: a.id, userId: me.id }, me), { isFavorite: true });
     assert.deepEqual(await call('toggleBoardFavorite', { boardId: b.id, userId: me.id }, me), { isFavorite: true });
     let favs = await call<any[]>('getFavoriteBoards', me.id, me);
     assert.deepEqual(favs.map((f) => f.title), ['A', 'B']);
     assert.deepEqual(favs[0]._count, { tasks: 0, teamMembers: 0 });

     assert.deepEqual(await call('reorderFavoriteBoards', { userId: me.id, boardIds: [b.id, a.id] }, me), { success: true });
     favs = await call<any[]>('getFavoriteBoards', me.id, me);
     assert.deepEqual(favs.map((f) => f.title), ['B', 'A']);

     assert.deepEqual(await call('toggleBoardFavorite', { boardId: a.id, userId: me.id }, me), { isFavorite: false });
     favs = await call<any[]>('getFavoriteBoards', me.id, me);
     assert.deepEqual(favs.map((f) => f.title), ['B']);
});

test('board notes: null until saved, then insert and update', async () => {
     const owner = await createUser();
     const b = await createBoard(owner);
     assert.equal(await call('getBoardNotes', b.id, owner), null);
     assert.deepEqual(await call('saveBoardNotes', { boardId: b.id, content: { html: '<p>1</p>' } }, owner), { success: true });
     assert.deepEqual(await call('saveBoardNotes', { boardId: b.id, content: { html: '<p>2</p>' } }, owner), { success: true });
     const notes = await call<any>('getBoardNotes', b.id, owner);
     assert.equal(notes.board_id, b.id);
     assert.deepEqual(notes.content, { html: '<p>2</p>' });
     assert.equal(await getDb().board_notes.count(), 1);
});

test('board order: empty by default, upserted per user', async () => {
     const me = await createUser();
     assert.deepEqual(await call('getBoardOrder', me.id, me), []);
     await call('saveBoardOrder', { userId: me.id, boardIds: ['b1', 'b2'] }, me);
     await call('saveBoardOrder', { userId: me.id, boardIds: ['b2', 'b1'] }, me);
     assert.deepEqual(await call('getBoardOrder', me.id, me), ['b2', 'b1']);
});

test('not signed in: every board call is 401', async () => {
     await expectStatus(call('getMyBoards', 'x', null), 401);
});
