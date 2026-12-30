/**
 * Reply and bounce detection (NG-91): matching by thread, In-Reply-To and
 * bounce text; reply stops the sequence, logs a CRM activity and notifies;
 * auto-reply does not stop it; bounce suppresses; cursor, dedup, sync interval.
 *
 * @module tests/db/outreach-inbox
 */

import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, createUser, getDb } from './harness';
import { setMailboxDriverFactory, type IncomingEmail } from '../../src/server/outreach/drivers';
import { runOutreachTick } from '../../src/server/outreach/scheduler';
import { syncInboxes, isDataError } from '../../src/server/outreach/inbox';

useTestDatabase();
process.env.NEXTAUTH_SECRET ??= 'test-secret-for-outreach';
afterEach(() => setMailboxDriverFactory(null));

const MON_10 = new Date('2026-12-07T09:00:00Z');

/**
 * Fake mailbox: sends get thread ids, the inbox returns queued messages.
 *
 * @returns Queue to push incoming mail into, and the cursors asked for.
 */
function fakeMailbox() {
     const inbox: IncomingEmail[] = [];
     const cursors: Array<string | null> = [];
     let n = 0;
     setMailboxDriverFactory(async () => ({
          async send(mail) {
               n += 1;
               return { providerMessageId: `p${n}`, threadId: mail.threadId ?? `t${n}`, rfcMessageId: `<m${n}@test>` };
          },
          async fetchNew(cursor) {
               cursors.push(cursor);
               return { messages: cursor === null ? [] : inbox.splice(0), cursor: String(Number(cursor ?? 0) + 1) };
          },
          async listSendAs() {
               return [];
          },
          async verify() {
               return { email: 'seb@heywesele.pl' };
          },
     }));
     return { inbox, cursors };
}

/**
 * @param over - Fields to override.
 * @returns Incoming message.
 */
function incoming(over: Partial<IncomingEmail>): IncomingEmail {
     return { providerMessageId: `in-${Math.random()}`, threadId: null, fromEmail: 'anna@sala.pl', subject: 'Re: Pytanie', snippet: 'Tak, prosimy o ofertę', rfcMessageId: null, inReplyTo: null, autoSubmitted: null, precedence: null, xAutoResponseSuppress: null, contentType: 'text/plain', receivedAt: MON_10, ...over };
}

test('inbox: replies stop, auto-replies do not, bounces suppress', async () => {
     const db = getDb();
     const { inbox, cursors } = fakeMailbox();
     const owner = await createUser({ role: 'OWNER' });
     const ws = await call<any>('createOutreachWorkspace', { name: 'HeyWesele' }, owner);
     const mb = await db.outreach_mailboxes.create({ data: { workspace_id: ws.id, provider: 'gmail', email: 'seb@heywesele.pl', credentials: 'v1:a:b:c', daily_limit: 30 } });
     const { id } = await call<any>('createOutreachSequence', { workspaceId: ws.id, name: 'E3' }, owner);
     await call('saveOutreachSteps', { sequenceId: id, steps: [{ subject: 'Pytanie', body: 'Treść' }, { subject: 'x', body: 'Przypomnienie', delay_days: 5, mode: 'reply' }] }, owner);
     await call('updateOutreachSequence', { id, data: { mailbox_ids: [mb.id], min_gap_seconds: 30, max_gap_seconds: 30 } }, owner);
     const company = await db.crm_companies.create({ data: { name: 'Sala' } });
     const names = ['anna', 'ola', 'ewa'];
     const contacts = await Promise.all(names.map((nm) => db.crm_contacts.create({ data: { company_id: company.id, first_name: nm, last_name: 'X', email: `${nm}@sala.pl` } })));
     await call('enrollOutreachContacts', { sequenceId: id, contacts: contacts.map((c) => ({ contactId: c.id })) }, owner);
     await call('setOutreachSequenceStatus', { id, status: 'active' }, owner);

     // First tick: cursor set before anything is sent, then one e-mail per minute
     for (let i = 0; i < 3; i++) await runOutreachTick(db, new Date(MON_10.getTime() + i * 60_000));
     assert.equal(cursors[0], null);
     const sent = await db.outreach_messages.findMany({ where: { direction: 'out' }, include: { outreach_enrollments: { include: { crm_contacts: true } } } });
     assert.equal(sent.length, 3);
     const byName = new Map(sent.map((m) => [m.outreach_enrollments.crm_contacts.first_name, m]));

     inbox.push(
          incoming({ threadId: byName.get('anna')!.thread_id, fromEmail: 'anna@sala.pl' }),
          incoming({ inReplyTo: byName.get('ola')!.rfc_message_id, fromEmail: 'ola@sala.pl', subject: 'Odpowiedź automatyczna: Pytanie', autoSubmitted: 'auto-replied' }),
          incoming({ fromEmail: 'mailer-daemon@googlemail.com', subject: 'Delivery Status Notification (Failure)', snippet: 'Address not found. Your message wasn\'t delivered to ewa@sala.pl because the address couldn\'t be found' }),
          incoming({ fromEmail: 'random@spam.pl', subject: 'Oferta SEO' }),
     );
     // Not due yet (synced less than 5 min ago)
     assert.deepEqual(await syncInboxes(db, new Date(MON_10.getTime() + 3 * 60_000)), { replies: 0, bounces: 0, autoReplies: 0 });
     assert.deepEqual(await syncInboxes(db, new Date(MON_10.getTime() + 10 * 60_000)), { replies: 1, bounces: 1, autoReplies: 1 });

     const status = async (nm: string) => (await db.outreach_enrollments.findFirstOrThrow({ where: { crm_contacts: { first_name: nm } } })).status;
     assert.equal(await status('anna'), 'replied');
     assert.equal(await status('ola'), 'active');
     assert.equal(await status('ewa'), 'bounced');
     assert.equal(await db.outreach_suppressions.count({ where: { workspace_id: ws.id, value: 'ewa@sala.pl', reason: 'bounced' } }), 1);
     assert.equal(await db.outreach_messages.count({ where: { direction: 'in' } }), 3);

     const activity = await db.crm_activities.findFirstOrThrow({ where: { contact_id: contacts[0].id } });
     assert.equal(activity.type, 'email');
     assert.match(activity.subject!, /^Odpowiedź \(mailing\): Re: Pytanie/);
     const note = await db.notifications.findFirstOrThrow({ where: { user_id: owner.id, type: 'outreach_reply' } });
     assert.match(note.message!, /anna X odpisał\(a\) na kampanię E3: Tak, prosimy o ofertę/);

     const mailbox = await db.outreach_mailboxes.findUniqueOrThrow({ where: { id: mb.id } });
     assert.equal(mailbox.sync_cursor, '2');

     // Follow-up goes only to Ola
     const due = new Date('2026-12-14T09:30:00Z');
     await runOutreachTick(db, due);
     await runOutreachTick(db, new Date(due.getTime() + 60_000));
     const followUps = await db.outreach_messages.findMany({ where: { direction: 'out', created_at: { gte: due } }, include: { outreach_enrollments: { include: { crm_contacts: true } } } });
     assert.deepEqual(followUps.map((m) => m.outreach_enrollments.crm_contacts.first_name), ['ola']);
});

test('inbox: only a message the database refuses is skipped; a passing failure is retried', () => {
     const prismaError = (name: string, code?: string) => Object.assign(new Error('x'), { name, code });
     assert.equal(isDataError(prismaError('PrismaClientKnownRequestError', 'P2000')), true);
     assert.equal(isDataError(prismaError('PrismaClientValidationError')), true);
     // Pool timeout, lost connection, unknown failure: the read is repeated, the reply is not lost
     assert.equal(isDataError(prismaError('PrismaClientKnownRequestError', 'P2024')), false);
     assert.equal(isDataError(prismaError('PrismaClientInitializationError', 'P1001')), false);
     assert.equal(isDataError(new Error('socket hang up')), false);
     assert.equal(isDataError('boom'), false);
});
