/**
 * Board invitations: send (e-mail), public lookup, accept (single use),
 * list and cancel, with their access rules.
 *
 * @module tests/db/invitations
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, createUser, createBoard, getDb, CallError } from './harness';
import { sendInvitation, describeInvitation, acceptInvitation, listBoardInvitations, cancelInvitation, type InvitationMailer } from '@/server/services/invitations';
import { RpcError } from '@/server/rpc/errors';

useTestDatabase();

/**
 * @param promise - Operation
 * @param status - Expected RpcError status
 */
async function rejects(promise: Promise<unknown>, status: number): Promise<void> {
     await assert.rejects(promise, (err: unknown) => (err instanceof RpcError || err instanceof CallError) && err.status === status);
}

/**
 * @param fail - Make the send fail
 * @returns Mailer recording messages
 */
function mailer(fail = false) {
     const sent: Array<{ to: string; subject: string; replyTo: string; text: string }> = [];
     const send: InvitationMailer = async (m) => {
          sent.push(m);
          return fail ? { error: 'domain not verified' } : {};
     };
     return { send, sent };
}

test('send: board members invite by e-mail; validation, duplicates, existing members and strangers', async () => {
     const owner = await createUser({ name: 'Olga', email: 'olga@example.com' });
     const member = await createUser({ email: 'mia@example.com' });
     const stranger = await createUser();
     const board = await createBoard(owner, { title: 'Klienci', members: [member] });
     const m = mailer();

     const res = await sendInvitation(getDb(), owner, { boardId: board.id, email: ' New@Example.com ' }, m.send);
     assert.equal(res.emailSent, true);
     assert.match(res.inviteUrl, new RegExp(`/invite/${res.invitation.token}$`));
     assert.equal(m.sent[0].to, 'new@example.com');
     assert.equal(m.sent[0].replyTo, 'olga@example.com');
     assert.match(m.sent[0].subject, /Olga zaprasza Cię do tablicy "Klienci"/);

     await rejects(sendInvitation(getDb(), owner, { boardId: board.id, email: 'new@example.com' }, m.send), 409);
     await rejects(sendInvitation(getDb(), owner, { boardId: board.id, email: 'MIA@example.com' }, m.send), 409);
     await rejects(sendInvitation(getDb(), owner, { boardId: board.id, email: 'olga@example.com' }, m.send), 400);
     await rejects(sendInvitation(getDb(), owner, { boardId: board.id, email: 'nope' }, m.send), 400);
     await rejects(sendInvitation(getDb(), stranger, { boardId: board.id, email: 'x@example.com' }, m.send), 403);
     await rejects(sendInvitation(getDb(), owner, { boardId: '00000000-0000-0000-0000-000000000000', email: 'x@example.com' }, m.send), 404);

     const failed = await sendInvitation(getDb(), owner, { boardId: board.id, email: 'other@example.com', role: 'GOD' }, mailer(true).send);
     assert.equal(failed.emailSent, false);
     assert.equal(failed.emailError, 'domain not verified');
     assert.equal((await getDb().board_invitations.findUnique({ where: { id: failed.invitation.id } }))?.role, 'MEMBER');
});

test('describe + accept: joins the team once; reuse, expiry and bad tokens are refused', async () => {
     const owner = await createUser({ name: 'Olga' });
     const guest = await createUser();
     const second = await createUser();
     const board = await createBoard(owner, { title: 'Klienci' });
     const { invitation } = await sendInvitation(getDb(), owner, { boardId: board.id, email: 'g@example.com' }, mailer().send);

     assert.deepEqual(await describeInvitation(getDb(), invitation.token), { status: 'pending', boardName: 'Klienci', inviterName: 'Olga', email: 'g@example.com', boardId: board.id, role: 'MEMBER' });
     await rejects(describeInvitation(getDb(), 'not-a-token'), 404);

     assert.deepEqual(await acceptInvitation(getDb(), guest, invitation.token), { success: true, boardId: board.id });
     assert.equal(await getDb().team_members.count({ where: { user_id: guest.id, team_id: board.teamId } }), 1);
     await rejects(acceptInvitation(getDb(), second, invitation.token), 400);
     assert.deepEqual(await describeInvitation(getDb(), invitation.token), { status: 'already_used' });

     const { invitation: old } = await sendInvitation(getDb(), owner, { boardId: board.id, email: 'late@example.com' }, mailer().send);
     await getDb().board_invitations.update({ where: { id: old.id }, data: { expires_at: new Date('2020-01-01') } });
     await rejects(acceptInvitation(getDb(), second, old.token), 400);
     assert.equal((await getDb().board_invitations.findUnique({ where: { id: old.id } }))?.status, 'expired');
});

test('concurrent accepts of one invitation add one member', async () => {
     const owner = await createUser();
     const guest = await createUser();
     const board = await createBoard(owner);
     const { invitation } = await sendInvitation(getDb(), owner, { boardId: board.id, email: 'g@example.com' }, mailer().send);
     const results = await Promise.allSettled([1, 2, 3].map(() => acceptInvitation(getDb(), guest, invitation.token)));
     assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
     assert.equal(await getDb().team_members.count({ where: { user_id: guest.id } }), 1);
});

test('list and cancel: board access required', async () => {
     const owner = await createUser();
     const stranger = await createUser();
     const board = await createBoard(owner);
     const { invitation } = await sendInvitation(getDb(), owner, { boardId: board.id, email: 'g@example.com' }, mailer().send);
     await rejects(listBoardInvitations(getDb(), stranger, board.id), 404);
     await rejects(cancelInvitation(getDb(), stranger, invitation.id), 404);
     assert.deepEqual(((await listBoardInvitations(getDb(), owner, board.id)) as any[]).map((i) => i.email), ['g@example.com']);
     await cancelInvitation(getDb(), owner, invitation.id);
     assert.deepEqual(await listBoardInvitations(getDb(), owner, board.id), []);
});
