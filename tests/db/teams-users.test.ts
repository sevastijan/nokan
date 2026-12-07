/**
 * Teams and users.
 *
 * @module tests/db/teams-users
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, createBoard, getDb } from './harness';

useTestDatabase();

test('getTeamMembersByBoardId: members of the board team; one team per board', async () => {
     const owner = await createUser({ name: 'Olga' });
     const m = await createUser({ name: 'Mia', custom_name: 'M' });
     const b = await createBoard(owner, { members: [m] });
     await assert.rejects(getDb().teams.create({ data: { name: 'Second', board_id: b.id, owner_id: owner.id } }), /idx_teams_board_id_unique/);
     const members = await call<any[]>('getTeamMembersByBoardId', b.id, owner);
     assert.deepEqual(members.map((u) => u.name).sort(), ['Mia', 'Olga']);
     assert.equal(members.find((u) => u.id === m.id).custom_name, 'M');
     await expectStatus(call('getTeamMembersByBoardId', b.id, await createUser()), 404);
});

test('users: current user, role by e-mail (MEMBER fallback), list, update own profile only', async () => {
     const me = await createUser({ name: 'Me', role: 'PROJECT_MANAGER' });
     const other = await createUser({ role: 'OWNER' });
     const current = await call<any>('getCurrentUser', { user: { email: other.email } }, me);
     assert.equal(current.id, me.id);
     assert.equal(current.password_hash, undefined);

     assert.equal(await call('getUserRole', other.email, me), 'OWNER');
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

test('new accounts default to MEMBER, not the removed client role (NG-82)', async () => {
     const row = await getDb().users.create({ data: { email: `new-${Date.now()}@example.com`, name: 'New' } });
     assert.equal(row.role, 'MEMBER');
});
