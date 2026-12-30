/**
 * Sending tab on the database (NG-111): the skip_holidays column and its switch,
 * the scheduler on a public holiday, what is ready before the start (DKIM is a
 * warning, no active mailbox blocks) and the test mail of a campaign.
 *
 * @module tests/db/outreach-sending
 */

import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, getDb } from './harness';
import { setMailboxDriverFactory } from '../../src/server/outreach/drivers';
import type { OutgoingEmail } from '../../src/server/outreach/mime';
import { runOutreachTick } from '../../src/server/outreach/scheduler';
import { sendReadiness } from '../../src/server/outreach/readiness';
import type { TxtResolver } from '../../src/server/outreach/dns';

useTestDatabase();
process.env.NEXTAUTH_SECRET ??= 'test-secret-for-outreach';
afterEach(() => setMailboxDriverFactory(null));

/** Epiphany 2027 (Wednesday), 09:00 in Warsaw. */
const EPIPHANY_9 = new Date('2027-01-06T08:00:00Z');
/** Wednesday 30.12.2026, 08:00 in Warsaw. */
const DEC_30_8 = new Date('2026-12-30T07:00:00Z');

/** DNS with SPF and DMARC but no DKIM key. */
const NO_DKIM: TxtResolver = async (name) => {
     if (name.startsWith('_dmarc.')) return [['v=DMARC1; p=none;']];
     if (name.includes('._domainkey.')) throw new Error('ENOTFOUND');
     return [['v=spf1 include:_spf.google.com ~all']];
};
/** DNS with all three records. */
const WITH_DKIM: TxtResolver = async (name) => (name.includes('._domainkey.') ? [['v=DKIM1; k=rsa; p=abc']] : await NO_DKIM(name));

/**
 * Installs a fake driver that records sends.
 *
 * @returns Sent e-mails.
 */
function fakeDriver(): OutgoingEmail[] {
     const sent: OutgoingEmail[] = [];
     setMailboxDriverFactory(async (_db, mailbox) => ({
          async send(mail) {
               sent.push(mail);
               return { providerMessageId: `p${sent.length}`, threadId: `t${sent.length}`, rfcMessageId: `<m${sent.length}@test>` };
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
 * Space with a sender and a viewer, one mailbox (20 a day), a one-mail draft
 * campaign and `recipients` contacts enrolled in it.
 *
 * @param recipients - Number of recipients.
 * @returns Fixtures.
 */
async function setup(recipients = 3) {
     const db = getDb();
     const owner = await createUser({ role: 'OWNER' });
     const sender = await createUser();
     const viewer = await createUser();
     const ws = await call<any>('createOutreachWorkspace', { name: 'FrostBase', privacy_url: 'https://frostbase.pl/polityka' }, owner);
     await call('updateOutreachWorkspace', { id: ws.id, data: { legal_footer: 'INTR Sp. z o.o.' } }, owner);
     await call('addOutreachMember', { workspaceId: ws.id, email: sender.email, role: 'sender' }, owner);
     await call('addOutreachMember', { workspaceId: ws.id, email: viewer.email, role: 'viewer' }, owner);
     const mailbox = await db.outreach_mailboxes.create({ data: { workspace_id: ws.id, provider: 'gmail', email: 'kontakt@frostbase.example', credentials: 'v1:a:b:c', daily_limit: 20, signature: 'Seb, FrostBase' } });
     const { id } = await call<any>('createOutreachSequence', { workspaceId: ws.id, name: 'Firmy HVAC' }, sender);
     await call('saveOutreachSteps', { sequenceId: id, steps: [{ subject: 'Wycena dla {{company}}', body: 'Dzień dobry,\nile zajmuje Państwu wycena?', delay_days: 0, mode: 'new_thread' }] }, sender);
     await call('updateOutreachSequence', { id, data: { mailbox_ids: [mailbox.id] } }, sender);
     const company = await db.crm_companies.create({ data: { name: 'Termo-Instal' } });
     const contacts = [];
     for (let i = 0; i < recipients; i++) contacts.push(await db.crm_contacts.create({ data: { company_id: company.id, first_name: 'Anna', last_name: `Nowak ${i}`, email: `biuro${i}@termo.example` } }));
     if (contacts.length) await call('enrollOutreachContacts', { sequenceId: id, contacts: contacts.map((c) => ({ contactId: c.id })) }, sender);
     return { db, owner, sender, viewer, ws, mailbox, id, contacts };
}

test('migration: skip_holidays exists, is on by default and the switch saves it', async () => {
     const { db, sender, viewer, id } = await setup(0);
     const [column] = await db.$queryRaw<Array<{ data_type: string; is_nullable: string; column_default: string }>>`
          SELECT data_type, is_nullable, column_default FROM information_schema.columns WHERE table_name = 'outreach_sequences' AND column_name = 'skip_holidays'`;
     assert.deepEqual(column, { data_type: 'boolean', is_nullable: 'NO', column_default: 'true' });
     assert.equal((await call<any>('getOutreachSequence', id, viewer)).skip_holidays, true);

     await expectStatus(call('updateOutreachSequence', { id, data: { skip_holidays: false } }, viewer), 403);
     await expectStatus(call('updateOutreachSequence', { id, data: { skip_holidays: 'nie' } }, sender), 400);
     await call('updateOutreachSequence', { id, data: { skip_holidays: false } }, sender);
     assert.equal((await call<any>('getOutreachSequence', id, viewer)).skip_holidays, false);
     await call('updateOutreachSequence', { id, data: { name: 'Firmy HVAC z rejestru' } }, sender); // other edits leave it alone
     assert.equal((await call<any>('getOutreachSequence', id, viewer)).skip_holidays, false);
});

test('scheduler: nothing goes out on a public holiday unless the campaign allows it', async () => {
     const { sender, id } = await setup(2);
     const sent = fakeDriver();
     await call('setOutreachSequenceStatus', { id, status: 'active' }, sender);

     assert.equal((await runOutreachTick(getDb(), EPIPHANY_9)).sent, 0);
     assert.equal(sent.length, 0);

     await call('updateOutreachSequence', { id, data: { skip_holidays: false } }, sender);
     assert.equal((await runOutreachTick(getDb(), EPIPHANY_9)).sent, 1);
     assert.equal(sent.length, 1);
});

test('scheduler: a follow-up lands after the holidays, counted in working days', async () => {
     const { db, sender, id } = await setup(1);
     await call('saveOutreachSteps', { sequenceId: id, steps: [{ subject: 'Wycena', body: 'Dzień dobry', delay_days: 0, mode: 'new_thread' }, { subject: 'Wycena', body: 'Przypominam', delay_days: 2, mode: 'reply' }] }, sender);
     fakeDriver();
     await call('setOutreachSequenceStatus', { id, status: 'active' }, sender);
     assert.equal((await runOutreachTick(db, DEC_30_8)).sent, 1);
     const enrollment = await db.outreach_enrollments.findFirstOrThrow({ where: { sequence_id: id } });
     // Wed 30.12 + 2 working days: Thu 31.12, then Mon 4.01 (1.01 is a holiday)
     assert.equal(enrollment.next_send_at?.toISOString(), '2027-01-04T07:00:00.000Z');
});

test('readiness: missing DKIM is a warning, the campaign still starts', async () => {
     const { db, sender, id } = await setup(3);
     const seq = await db.outreach_sequences.findUniqueOrThrow({ where: { id } });
     const before = await sendReadiness(db, seq, DEC_30_8, NO_DKIM);
     assert.deepEqual(before.domains, [{ domain: 'frostbase.example', dkim: false }]);
     assert.deepEqual(before.mailboxes, { pool: 1, active: 1 });
     assert.deepEqual(before.recipients, { total: 3, queued: 3, blocked: 0 });
     assert.deepEqual(before.footer, { legal_footer: true, privacy_url: true });
     assert.equal(before.test_sent_at, null);
     assert.deepEqual(before.plan.days, [{ date: '2026-12-30', count: 3, holiday: false }]);
     assert.deepEqual((await sendReadiness(db, seq, DEC_30_8, WITH_DKIM)).domains, [{ domain: 'frostbase.example', dkim: true }]);

     assert.equal((await call<any>('setOutreachSequenceStatus', { id, status: 'active' }, sender)).status, 'active');
});

test('readiness: no active mailbox blocks the start, as before', async () => {
     const { db, sender, mailbox, id } = await setup(1);
     await db.outreach_mailboxes.update({ where: { id: mailbox.id }, data: { status: 'disconnected' } });
     const seq = await db.outreach_sequences.findUniqueOrThrow({ where: { id } });
     const ready = await sendReadiness(db, seq, DEC_30_8, WITH_DKIM);
     assert.deepEqual(ready.mailboxes, { pool: 1, active: 0 });
     assert.equal(ready.plan.complete, false);
     await expectStatus(call('setOutreachSequenceStatus', { id, status: 'active' }, sender), 400);
     assert.equal((await db.outreach_sequences.findUniqueOrThrow({ where: { id } })).status, 'draft');
});

test('readiness: blocked recipients are counted and left out of the plan; the plan follows the switch', async () => {
     const { db, owner, sender, viewer, ws, id, contacts } = await setup(25);
     await db.crm_contacts.update({ where: { id: contacts[0].id }, data: { consent_status: 'refused' } });
     await call('addOutreachSuppressions', { workspaceId: ws.id, values: [contacts[1].email] }, owner);

     const viaRpc = await call<any>('getOutreachSendReadiness', id, viewer);
     assert.deepEqual(viaRpc.recipients, { total: 25, queued: 23, blocked: 2 });
     assert.equal(viaRpc.plan.total, 23);
     assert.equal(viaRpc.timezone, 'Europe/Warsaw');
     await expectStatus(call('getOutreachSendReadiness', id, await createUser()), 404);

     const seq = await db.outreach_sequences.findUniqueOrThrow({ where: { id } });
     const plan = (await sendReadiness(db, seq, new Date('2026-12-31T07:00:00Z'), WITH_DKIM)).plan;
     assert.deepEqual(plan.days, [{ date: '2026-12-31', count: 20, holiday: false }, { date: '2027-01-01', count: 0, holiday: true }, { date: '2027-01-04', count: 3, holiday: false }]);
     await call('updateOutreachSequence', { id, data: { skip_holidays: false } }, sender);
     const open = (await sendReadiness(db, await db.outreach_sequences.findUniqueOrThrow({ where: { id } }), new Date('2026-12-31T07:00:00Z'), WITH_DKIM)).plan;
     assert.deepEqual(open.days, [{ date: '2026-12-31', count: 20, holiday: false }, { date: '2027-01-01', count: 3, holiday: false }]);
});

test('test mail: goes to the caller only, as the first recipient would get it, and is remembered', async () => {
     const { db, sender, viewer, id, contacts } = await setup(2);
     const sent = fakeDriver();
     await expectStatus(call('sendOutreachSequenceTest', id, viewer), 403);
     assert.deepEqual(await call('sendOutreachSequenceTest', id, sender), { sentTo: sender.email });

     assert.equal(sent.length, 1);
     assert.equal(sent[0].to.email, sender.email);
     assert.equal(sent[0].subject, '[Test] Wycena dla Termo-Instal');
     assert.match(sent[0].text, /^Dzień dobry,\nile zajmuje Państwu wycena\?\n\nSeb, FrostBase\n\n--\nINTR Sp\. z o\.o\./);
     assert.match(sent[0].text, /Nie chcesz więcej wiadomości\?/);
     // nothing is recorded as sent to a recipient and nobody moves in the campaign
     assert.equal(await db.outreach_messages.count(), 0);
     const enrollments = await db.outreach_enrollments.findMany({ where: { sequence_id: id } });
     assert.deepEqual(enrollments.map((e) => [e.next_step, e.status]), contacts.map(() => [0, 'active']));
     assert.equal((await db.outreach_sequences.findUniqueOrThrow({ where: { id } })).status, 'draft');

     const seq = await db.outreach_sequences.findUniqueOrThrow({ where: { id } });
     assert.ok((await sendReadiness(db, seq, DEC_30_8, WITH_DKIM)).test_sent_at);
});

test('test mail: needs a mail and an active mailbox', async () => {
     const { db, sender, mailbox, id } = await setup(0);
     fakeDriver();
     await db.outreach_mailboxes.update({ where: { id: mailbox.id }, data: { status: 'paused' } });
     await expectStatus(call('sendOutreachSequenceTest', id, sender), 400);
     const empty = await call<any>('createOutreachSequence', { workspaceId: (await db.outreach_sequences.findUniqueOrThrow({ where: { id } })).workspace_id, name: 'Pusta' }, sender);
     await expectStatus(call('sendOutreachSequenceTest', empty.id, sender), 400);
});

test('readiness: the daily limit is rolling, yesterday\'s mails do not use up today', async () => {
     const { db, mailbox, id } = await setup(41);
     const enrollments = await db.outreach_enrollments.findMany({ where: { sequence_id: id }, take: 20 });
     // yesterday (Wed 30.12) the mailbox sent its full limit between 08:00 and 09:35 for another purpose
     for (const [i, e] of enrollments.entries()) {
          await db.outreach_messages.create({ data: { enrollment_id: e.id, mailbox_id: mailbox.id, direction: 'out', kind: 'step', subject: 'Wczoraj', created_at: new Date(DEC_30_8.getTime() + i * 5 * 60_000) } });
     }
     const seq = await db.outreach_sequences.findUniqueOrThrow({ where: { id } });
     const thursday8 = new Date('2026-12-31T07:00:00Z');
     const plan = (await sendReadiness(db, seq, thursday8, WITH_DKIM)).plan;
     // all of yesterday's mails are older than 24 h before today's hours end, so today has the full 20
     assert.deepEqual(plan.days, [{ date: '2026-12-31', count: 20, holiday: false }, { date: '2027-01-01', count: 0, holiday: true }, { date: '2027-01-04', count: 20, holiday: false }, { date: '2027-01-05', count: 1, holiday: false }]);
     assert.equal(plan.lastDate, '2027-01-05');

     // a mail sent this morning does count against today
     await db.outreach_messages.create({ data: { enrollment_id: enrollments[0].id, mailbox_id: mailbox.id, direction: 'out', kind: 'step', subject: 'Dziś', created_at: new Date(thursday8.getTime() + 60_000) } });
     const later = (await sendReadiness(db, seq, new Date(thursday8.getTime() + 10 * 60_000), WITH_DKIM)).plan;
     assert.equal(later.days[0].count, 19);
});
