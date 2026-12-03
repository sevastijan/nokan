/**
 * Client submissions and task e-mail decisions.
 *
 * @module tests/db/submissions
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, createBoard, getDb } from './harness';
import { sendTaskEmail } from '@/server/services/taskEmail';

useTestDatabase();

/**
 * Board with a client attached through board_clients.
 *
 * @returns Owner, client, manager and board.
 */
async function setup() {
     const owner = await createUser({ role: 'OWNER', name: 'Boss' });
     const pm = await createUser({ role: 'PROJECT_MANAGER' });
     const client = await createUser({ role: 'CLIENT', name: 'Klara' });
     const board = await createBoard(owner, { columns: ['Inbox', 'Doing'] });
     await getDb().board_clients.create({ data: { board_id: board.id, client_id: client.id } });
     await getDb().priorities.create({ data: { id: 'medium', label: 'Medium', color: '#aa0' } });
     return { owner, pm, client, board };
}

test('createSubmission creates a task in the first column with the first status and notifies managers', async () => {
     const { owner, pm, client, board } = await setup();
     const sub = await call<any>('createSubmission', { title: 'Bug', description: 'It breaks', priority: 'medium', client_id: client.id, board_id: board.id }, client);
     assert.equal(sub.title, 'Bug');
     assert.equal(sub.board_title, board.id ? (await getDb().boards.findUnique({ where: { id: board.id } }))?.title : '');
     assert.equal(sub.column_id, board.columnIds[0]);
     assert.ok(sub.submission_id);

     const task = await getDb().tasks.findUnique({ where: { id: sub.task_id } });
     assert.equal(task?.user_id, client.id);
     const firstStatus = await getDb().statuses.findFirst({ where: { board_id: board.id }, orderBy: { order_index: 'asc' } });
     assert.equal(task?.status_id, firstStatus?.id);
     const stored = await getDb().submissions.findUnique({ where: { id: sub.submission_id } });
     assert.equal(stored?.status, 'pending');

     const notes = await getDb().notifications.findMany({ where: { type: 'new_submission' } });
     assert.deepEqual(notes.map((n) => n.user_id).sort(), [owner.id, pm.id].sort());
     assert.equal(notes[0].message, 'Nowe zgłoszenie od Klara: Bug');
});

test('createSubmission: only for oneself and only on accessible boards', async () => {
     const { client, board, owner } = await setup();
     const stranger = await createUser({ role: 'CLIENT' });
     await expectStatus(call('createSubmission', { title: 'x', description: 'x', priority: 'medium', client_id: owner.id, board_id: board.id }, client), 403);
     await expectStatus(call('createSubmission', { title: 'x', description: 'x', priority: 'medium', client_id: stranger.id, board_id: board.id }, stranger), 404);
});

test('getAllSubmissions: managers see all with client info, clients only their own', async () => {
     const { pm, client, board } = await setup();
     const other = await createUser({ role: 'CLIENT', name: 'Olek' });
     await getDb().board_clients.create({ data: { board_id: board.id, client_id: other.id } });
     await call('createSubmission', { title: 'A', description: 'a', priority: 'medium', client_id: client.id, board_id: board.id }, client);
     await call('createSubmission', { title: 'B', description: 'b', priority: 'medium', client_id: other.id, board_id: board.id }, other);

     const all = await call<any[]>('getAllSubmissions', undefined, pm);
     assert.deepEqual(all.map((s) => s.title).sort(), ['A', 'B']);
     assert.equal(all.find((s) => s.title === 'A').client_name, 'Klara');
     assert.equal(all.find((s) => s.title === 'A').client_email, client.email);
     assert.deepEqual((await call<any[]>('getAllSubmissions', undefined, client)).map((s) => s.title), ['A']);
});

test('updateSubmission updates submission and task; deleteSubmission removes both; strangers 403', async () => {
     const { client, board, pm } = await setup();
     const other = await createUser({ role: 'CLIENT' });
     const sub = await call<any>('createSubmission', { title: 'A', description: 'a', priority: 'medium', client_id: client.id, board_id: board.id }, client);
     const upd = await call<any>('updateSubmission', { submissionId: sub.submission_id, taskId: sub.task_id, data: { title: 'A2' } }, client);
     assert.equal(upd.title, 'A2');
     assert.equal((await getDb().tasks.findUnique({ where: { id: sub.task_id } }))?.title, 'A2');
     assert.equal((await getDb().submissions.findUnique({ where: { id: sub.submission_id } }))?.title, 'A2');

     await expectStatus(call('updateSubmission', { submissionId: sub.submission_id, taskId: sub.task_id, data: { title: 'x' } }, other), 403);
     await expectStatus(call('deleteSubmission', { submissionId: sub.submission_id, taskId: sub.task_id }, other), 403);
     assert.equal(await call('deleteSubmission', { submissionId: sub.submission_id, taskId: sub.task_id }, pm), null);
     assert.equal(await getDb().submissions.count(), 0);
     assert.equal(await getDb().tasks.count({ where: { id: sub.task_id } }), 0);
});

test('task e-mail: honours preferences, never mails the actor, reports unknown recipients', async () => {
     const actor = await createUser();
     const r = await createUser();
     const sent: string[] = [];
     const send = async (p: { recipientEmail: string }) => {
          sent.push(p.recipientEmail);
          return { success: true };
     };
     const req = { type: 'new_comment' as const, taskId: 't', taskTitle: 'T', boardId: 'b', recipientId: r.id };
     assert.deepEqual(await sendTaskEmail(getDb(), req, actor.email, send as never), { status: 'sent' });
     assert.deepEqual(sent, [r.email]);
     assert.equal((await sendTaskEmail(getDb(), req, r.email, send as never)).status, 'skipped');
     await getDb().notification_preferences.create({ data: { user_id: r.id, email_new_comment: false } });
     assert.equal((await sendTaskEmail(getDb(), req, actor.email, send as never)).status, 'skipped');
     assert.deepEqual(await sendTaskEmail(getDb(), { ...req, recipientId: '00000000-0000-0000-0000-000000000000' }, actor.email, send as never), { status: 'recipient_not_found' });
});
