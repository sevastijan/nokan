/**
 * Teams and users.
 *
 * @module tests/db/teams-users
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, createBoard, getDb } from './harness';

useTestDatabase();

test('addTeam adds the owner and members once; getTeams and getMyTeams list it', async () => {
     const owner = await createUser({ name: 'Olga' });
     const m = await createUser({ name: 'Mia' });
     const team = await call<any>('addTeam', { name: 'Ops', owner_id: owner.id, members: [m.id, owner.id] }, owner);
     assert.equal(team.name, 'Ops');
     assert.equal(team.owner_id, owner.id);
     assert.equal(team.board_id, null);
     assert.deepEqual(team.users.map((u: any) => u.user.name).sort(), ['Mia', 'Olga']);

     assert.deepEqual((await call<any[]>('getTeams', owner.id, owner)).map((t) => t.name), ['Ops']);
     assert.deepEqual((await call<any[]>('getMyTeams', m.id, m)).map((t) => t.name), ['Ops']);
     const loner = await createUser();
     assert.deepEqual(await call('getMyTeams', loner.id, loner), []);
});

test('addTeam: not for somebody else (unless manager), board must be accessible', async () => {
     const me = await createUser();
     const other = await createUser();
     const pm = await createUser({ role: 'PROJECT_MANAGER' });
     const foreign = await createBoard(other);
     await expectStatus(call('addTeam', { name: 'X', owner_id: other.id, members: [] }, me), 403);
     await expectStatus(call('addTeam', { name: 'X', owner_id: me.id, board_id: foreign.id, members: [] }, me), 404);
     const t = await call<any>('addTeam', { name: 'ForOther', owner_id: other.id, members: [] }, pm);
     assert.equal(t.owner_id, other.id);
     await expectStatus(call('getTeams', other.id, me), 403);
});

test('updateTeam renames and replaces members, keeping the owner', async () => {
     const owner = await createUser();
     const a = await createUser({ name: 'A' });
     const b = await createUser({ name: 'B' });
     const team = await call<any>('addTeam', { name: 'T', owner_id: owner.id, members: [a.id] }, owner);
     const updated = await call<any>('updateTeam', { id: team.id, name: 'T2', members: [b.id], owner_id: owner.id }, owner);
     assert.equal(updated.name, 'T2');
     assert.deepEqual(updated.users.map((u: any) => u.user_id).sort(), [owner.id, b.id].sort());
     await expectStatus(call('updateTeam', { id: team.id, name: 'hack', members: [], owner_id: a.id }, a), 403);
});

test('deleteTeam removes team and members; only owner or manager', async () => {
     const owner = await createUser();
     const m = await createUser();
     const team = await call<any>('addTeam', { name: 'T', owner_id: owner.id, members: [m.id] }, owner);
     await expectStatus(call('deleteTeam', team.id, m), 403);
     assert.deepEqual(await call('deleteTeam', team.id, owner), { id: team.id });
     assert.equal(await getDb().teams.count({ where: { id: team.id } }), 0);
     assert.equal(await getDb().team_members.count({ where: { team_id: team.id } }), 0);
     await expectStatus(call('deleteTeam', team.id, owner), 404);
});

test('updateTeamBoards replaces links; foreign boards rejected', async () => {
     const owner = await createUser();
     const other = await createUser();
     const b1 = await createBoard(owner);
     const b2 = await createBoard(owner);
     const foreign = await createBoard(other);
     const team = await call<any>('addTeam', { name: 'T', owner_id: owner.id, members: [] }, owner);
     await call('updateTeamBoards', { teamId: team.id, boardIds: [b1.id, b2.id] }, owner);
     await call('updateTeamBoards', { teamId: team.id, boardIds: [b2.id] }, owner);
     assert.deepEqual((await getDb().team_boards.findMany({ where: { team_id: team.id } })).map((r) => r.board_id), [b2.id]);
     await expectStatus(call('updateTeamBoards', { teamId: team.id, boardIds: [foreign.id] }, owner), 404);
});

test('getTeamMembersByBoardId: distinct members of board teams', async () => {
     const owner = await createUser({ name: 'Olga' });
     const m = await createUser({ name: 'Mia', custom_name: 'M' });
     const b = await createBoard(owner, { members: [m] });
     await getDb().teams.create({ data: { name: 'Second', board_id: b.id, owner_id: owner.id, team_members: { create: [{ user_id: m.id }] } } });
     const members = await call<any[]>('getTeamMembersByBoardId', b.id, owner);
     assert.deepEqual(members.map((u) => u.name).sort(), ['Mia', 'Olga']);
     assert.equal(members.find((u) => u.id === m.id).custom_name, 'M');
     await expectStatus(call('getTeamMembersByBoardId', b.id, await createUser()), 404);
});

test('users: current user, role by e-mail (MEMBER fallback), list, update own profile only', async () => {
     const me = await createUser({ name: 'Me', role: 'PROJECT_MANAGER' });
     const other = await createUser({ role: 'CLIENT' });
     const current = await call<any>('getCurrentUser', { user: { email: other.email } }, me);
     assert.equal(current.id, me.id);
     assert.equal(current.password_hash, undefined);

     assert.equal(await call('getUserRole', other.email, me), 'CLIENT');
     assert.equal(await call('getUserRole', 'nobody@x.io', me), 'MEMBER');
     assert.equal(await call('getUserRole', '', me), 'MEMBER');

     const all = await call<any[]>('getAllUsers', undefined, me);
     assert.equal(all.length, 2);
     assert.equal(all.find((u) => u.id === me.id).role, 'PROJECT_MANAGER');

     const upd = await call<any>('updateUser', { userId: me.id, updates: { custom_name: '  Boss  ', custom_image: '' } }, me);
     assert.equal(upd.custom_name, 'Boss');
     assert.equal(upd.custom_image, null);
     await expectStatus(call('updateUser', { userId: me.id, updates: {} }, me), 400);
     await expectStatus(call('updateUser', { userId: other.id, updates: { custom_name: 'x' } }, me), 403);
     await expectStatus(call('getAllUsers', undefined, null), 401);
});
