/**
 * Client management and the client's own boards and submissions.
 *
 * @module tests/db/clients
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, createBoard, createTask, getDb } from './harness';

useTestDatabase();

test('managers assign, list, update and remove clients; duplicates 409, unknown 404', async () => {
     const pm = await createUser({ role: 'PROJECT_MANAGER' });
     const client = await createUser({ role: 'CLIENT', name: 'Klara' });
     await createUser({ role: 'MEMBER' });
     const board = await createBoard(pm);

     assert.deepEqual((await call<any[]>('getAllClients', undefined, pm)).map((u) => u.name), ['Klara']);
     const bc = await call<any>('assignClientToBoard', { boardId: board.id, clientExternalId: client.id, can_delete_own: false }, pm);
     assert.equal(bc.client_id, client.id);
     assert.equal(bc.assigned_by, pm.id);
     assert.equal(bc.can_delete_own, false);
     assert.equal(bc.can_edit_after_submission, true);
     await expectStatus(call('assignClientToBoard', { boardId: board.id, clientExternalId: client.id }, pm), 409);
     await expectStatus(call('assignClientToBoard', { boardId: board.id, clientExternalId: '00000000-0000-0000-0000-000000000000' }, pm), 404);

     const list = await call<any[]>('getBoardClients', board.id, pm);
     assert.equal(list.length, 1);
     assert.equal(list[0].client.name, 'Klara');

     const upd = await call<any>('updateClientPermissions', { boardClientId: bc.id, can_edit_after_submission: false }, pm);
     assert.equal(upd.can_edit_after_submission, false);
     await expectStatus(call('updateClientPermissions', { boardClientId: bc.id }, pm), 400);

     assert.deepEqual(await call('getClientBoards', client.id, client), [board.id]);
     assert.deepEqual(await call('getClientBoardAssignments', client.id, pm), [{ id: bc.id, board_id: board.id }]);

     assert.deepEqual(await call('removeClientFromBoard', { boardClientId: bc.id }, pm), { id: bc.id, clientId: client.id });
     assert.deepEqual(await call('getClientBoards', client.id, client), []);
});

test('client management is for managers; clients read only their own data', async () => {
     const member = await createUser({ role: 'MEMBER' });
     const client = await createUser({ role: 'CLIENT' });
     const other = await createUser({ role: 'CLIENT' });
     const board = await createBoard(member);
     await expectStatus(call('getAllClients', undefined, member), 403);
     await expectStatus(call('assignClientToBoard', { boardId: board.id, clientExternalId: client.id }, member), 403);
     await expectStatus(call('getBoardClients', board.id, client), 403);
     await expectStatus(call('getClientBoards', other.id, client), 403);
     await expectStatus(call('getClientSubmissions', other.id, client), 403);
});

test('getClientSubmissions and getClientBoardsWithDetails', async () => {
     const owner = await createUser({ role: 'OWNER' });
     const client = await createUser({ role: 'CLIENT' });
     const board = await createBoard(owner, { title: 'Proj' });
     await getDb().board_clients.create({ data: { board_id: board.id, client_id: client.id } });
     await getDb().priorities.create({ data: { id: 'medium', label: 'M', color: '#1' } });
     await createTask(board.id, board.columnIds[0]);
     const sub = await call<any>('createSubmission', { title: 'Help', description: 'd', priority: 'medium', client_id: client.id, board_id: board.id }, client);

     const subs = await call<any[]>('getClientSubmissions', client.id, client);
     assert.equal(subs.length, 1);
     assert.equal(subs[0].submission_id, sub.submission_id);
     assert.equal(subs[0].board_title, 'Proj');
     assert.ok(subs[0].status.label);

     const boards = await call<any[]>('getClientBoardsWithDetails', client.id, client);
     assert.deepEqual(boards.map((b) => [b.title, b._count.tasks]), [['Proj', 2]]);
});
