/**
 * Outreach scheduler (NG-90): mailbox rotation, one e-mail per mailbox per tick,
 * gaps, sending window, daily limit, follow-ups in the same thread from the same
 * mailbox, skip rules at send time, auth errors and auto-pause.
 *
 * @module tests/db/outreach-scheduler
 */

import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, createUser, getDb } from './harness';
import { setMailboxDriverFactory, MailboxAuthError } from '../../src/server/outreach/drivers';
import type { OutgoingEmail } from '../../src/server/outreach/mime';
import { runOutreachTick } from '../../src/server/outreach/scheduler';

useTestDatabase();
process.env.NEXTAUTH_SECRET ??= 'test-secret-for-outreach';
afterEach(() => setMailboxDriverFactory(null));

/** Monday 10:00 in Warsaw. */
const MON_10 = new Date('2026-12-07T09:00:00Z');

/**
 * @param base - Start.
 * @param minutes - Minutes to add.
 * @returns New date.
 */
const plus = (base: Date, minutes: number) => new Date(base.getTime() + minutes * 60_000);

/**
 * Installs a fake driver that records sends.
 *
 * @param fail - Optional error thrown instead of sending.
 * @returns Sent e-mails with the mailbox they left from.
 */
function fakeDriver(fail?: Error) {
     const sent: Array<{ from: string; mail: OutgoingEmail }> = [];
     setMailboxDriverFactory(async (_db, mailbox) => ({
          async send(mail) {
               if (fail) throw fail;
               sent.push({ from: mailbox.email, mail });
               const n = sent.length;
               return { providerMessageId: `p${n}`, threadId: mail.threadId ?? `t${n}`, rfcMessageId: `<m${n}@test>` };
          },
          async fetchNew() {
               return { messages: [], cursor: '1' };
          },
          async listSendAs() {
               return [];
          },
          async verify() {
               return { email: mailbox.email };
          },
     }));
     return sent;
}

/**
 * Active two-step sequence with two mailboxes and three recipients.
 *
 * @returns Fixtures.
 */
async function setup() {
     const db = getDb();
     const owner = await createUser({ role: 'OWNER' });
     const ws = await call<any>('createOutreachWorkspace', { name: 'HeyWesele', privacy_url: 'https://heywesele.pl/polityka' }, owner);
     const mk = (email: string) => db.outreach_mailboxes.create({ data: { workspace_id: ws.id, provider: 'gmail', email, display_name: 'Seb', credentials: 'v1:a:b:c' } });
     const a = await mk('a@heywesele.pl');
     const b = await mk('b@heywesele.pl');
     const { id } = await call<any>('createOutreachSequence', { workspaceId: ws.id, name: 'E3' }, owner);
     await call('saveOutreachSteps', { sequenceId: id, steps: [
          { subject: 'Pytanie: {{company}}', body: 'Dzień dobry {{first_name}}, {{link}}', delay_days: 0, mode: 'new_thread' },
          { subject: 'x', body: 'Przypominam się.', delay_days: 2, mode: 'reply' },
     ] }, owner);
     await call('updateOutreachSequence', { id, data: { mailbox_ids: [a.id, b.id], min_gap_seconds: 60, max_gap_seconds: 120 } }, owner);
     const company = await db.crm_companies.create({ data: { name: 'Sala' } });
     const contacts = await Promise.all(['anna', 'ola', 'ewa'].map((n) => db.crm_contacts.create({ data: { company_id: company.id, first_name: n, last_name: 'X', email: `${n}@sala.pl` } })));
     await call('enrollOutreachContacts', { sequenceId: id, contacts: contacts.map((c) => ({ contactId: c.id, variables: { link: `https://heywesele.pl/?u=${c.first_name}` } })) }, owner);
     await call('setOutreachSequenceStatus', { id, status: 'active' }, owner);
     return { db, owner, ws, a, b, sequenceId: id, contacts, company };
}

test('scheduler: rotation, gaps, window, follow-ups in thread, daily limit', async () => {
     const { db, owner, a, b, sequenceId, company } = await setup();
     const sent = fakeDriver();

     assert.deepEqual(await runOutreachTick(db, MON_10), { sent: 2, failed: 0, paused: [], inbox: { replies: 0, bounces: 0, autoReplies: 0 } });
     assert.deepEqual(sent.map((s) => s.from).sort(), ['a@heywesele.pl', 'b@heywesele.pl']);
     assert.equal(sent[0].mail.subject, 'Pytanie: Sala');
     assert.match(sent[0].mail.text, /^Dzień dobry (anna|ola), https:\/\/heywesele\.pl\/\?u=/);
     assert.match(sent[0].mail.unsubscribeUrl!, /\/u\/[0-9a-f-]+\./);

     assert.equal((await runOutreachTick(db, plus(MON_10, 0.5))).sent, 0); // gap of 60-120 s
     assert.equal((await runOutreachTick(db, plus(MON_10, 5))).sent, 1);
     assert.equal((await runOutreachTick(db, plus(MON_10, 10))).sent, 0); // nothing due

     const rows = await db.outreach_enrollments.findMany({ where: { sequence_id: sequenceId } });
     assert.ok(rows.every((r) => r.next_step === 1 && r.status === 'active' && r.mailbox_id && r.thread_id));
     assert.ok(rows.every((r) => r.next_send_at!.toISOString().startsWith('2026-12-09')));

     // Outside the window and on the weekend nothing goes out
     assert.equal((await runOutreachTick(db, new Date('2026-12-09T19:00:00Z'))).sent, 0);

     // Wednesday: follow-ups from each enrollment's own mailbox, in its thread
     const wed = new Date('2026-12-09T09:10:00Z');
     assert.equal((await runOutreachTick(db, wed)).sent, 2);
     assert.equal((await runOutreachTick(db, plus(wed, 5))).sent, 1);
     const followUps = sent.slice(3);
     for (const f of followUps) {
          const first = sent.slice(0, 3).find((s) => s.mail.to.email === f.mail.to.email)!;
          assert.equal(f.from, first.from);
          assert.equal(f.mail.subject, 'Pytanie: Sala');
          assert.ok(f.mail.inReplyTo);
          assert.deepEqual(f.mail.references, [f.mail.inReplyTo]);
          assert.ok(f.mail.threadId);
     }
     assert.equal(await db.outreach_enrollments.count({ where: { sequence_id: sequenceId, status: 'finished' } }), 3);
     assert.equal(await db.outreach_messages.count({ where: { direction: 'out' } }), 6);

     // Daily limit: a has sent within 24 h, b is paused
     await db.outreach_mailboxes.update({ where: { id: a.id }, data: { daily_limit: 1 } });
     await db.outreach_mailboxes.update({ where: { id: b.id }, data: { status: 'paused' } });
     const late = await db.crm_contacts.create({ data: { company_id: company.id, first_name: 'Iza', last_name: 'X', email: 'iza@sala.pl' } });
     await call('enrollOutreachContacts', { sequenceId, contacts: [{ contactId: late.id, variables: { link: 'x' } }] }, owner);
     assert.equal((await runOutreachTick(db, plus(wed, 30))).sent, 0);
     assert.equal((await runOutreachTick(db, new Date('2026-12-10T09:30:00Z'))).sent, 1);
     assert.equal(sent.at(-1)!.from, 'a@heywesele.pl');
     assert.equal((await runOutreachTick(db, new Date('2026-12-12T09:30:00Z'))).sent, 0); // Saturday
});

test('scheduler: skip rules, auth error, auto-pause on unsubscribes', async () => {
     const { db, a, sequenceId, contacts, ws } = await setup();
     const [anna, ola, ewa] = contacts;
     const enr = async (contactId: string) => db.outreach_enrollments.findFirstOrThrow({ where: { sequence_id: sequenceId, contact_id: contactId } });
     await db.outreach_enrollments.update({ where: { id: (await enr(anna.id)).id }, data: { variables: {} } });
     await db.outreach_suppressions.create({ data: { workspace_id: ws.id, value: 'ola@sala.pl', reason: 'unsubscribed' } });

     const sent = fakeDriver();
     const res = await runOutreachTick(db, MON_10);
     assert.equal(res.sent, 0);
     assert.equal(res.failed, 2);
     assert.equal((await enr(anna.id)).status, 'paused');
     assert.equal((await enr(anna.id)).last_error, 'Brak wartości zmiennych: link');
     assert.equal((await enr(ola.id)).status, 'unsubscribed');
     assert.equal(sent.length, 0);

     // Auth error disconnects the mailbox and retries the recipient later
     fakeDriver(new MailboxAuthError('revoked'));
     await db.outreach_mailboxes.update({ where: { id: a.id }, data: { status: 'paused' } });
     const r2 = await runOutreachTick(db, plus(MON_10, 5));
     assert.equal(r2.failed, 1);
     const e = await enr(ewa.id);
     assert.equal(e.last_error, 'revoked');
     assert.equal(e.status, 'active');
     assert.ok(e.next_send_at! > plus(MON_10, 30));
     assert.equal(await db.outreach_mailboxes.count({ where: { status: 'disconnected' } }), 1);

     // Two unsubscribes in a row since start pause the sequence
     await db.outreach_enrollments.update({ where: { id: (await enr(anna.id)).id }, data: { status: 'unsubscribed', updated_at: new Date() } });
     await db.outreach_enrollments.update({ where: { id: (await enr(ola.id)).id }, data: { updated_at: new Date() } });
     const r3 = await runOutreachTick(db, plus(MON_10, 60));
     assert.deepEqual(r3.paused, [sequenceId]);
     assert.equal((await db.outreach_sequences.findUniqueOrThrow({ where: { id: sequenceId } })).status, 'paused');
});
