/**
 * Mails tab of a campaign (NG-110): the preview shows the address the mail
 * really leaves from and renders an unsaved draft; the test mail goes only to
 * the caller, through a stub driver, and leaves recipients and history alone.
 *
 * @module tests/db/outreach-step-test
 */

import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, getDb } from './harness';
import { setMailboxDriverFactory, MailboxAuthError, type MailboxDriver } from '../../src/server/outreach/drivers';
import { formatAddress, type OutgoingEmail } from '../../src/server/outreach/mime';

useTestDatabase();
process.env.NEXTAUTH_SECRET ??= 'test-secret-for-outreach';
afterEach(() => setMailboxDriverFactory(null));

const STEPS = [
     { subject: 'Wycena dla {{company|Państwa firmy}}', body: '{{powitanie|Dzień dobry}},\nile zajmuje u Państwa wycena?', delay_days: 0, mode: 'new_thread' },
     { subject: 'Wycena, przypomnienie', body: 'Przypominam się z pytaniem.', delay_days: 5, mode: 'reply' },
];

/**
 * Replaces the mail provider with one that records what it was asked to send.
 *
 * @param fail - Error to throw instead of sending.
 * @returns The recorded e-mails.
 */
function stubDriver(fail?: Error): OutgoingEmail[] {
     const sent: OutgoingEmail[] = [];
     const driver: MailboxDriver = {
          send: async (mail) => {
               if (fail) throw fail;
               sent.push(mail);
               return { providerMessageId: 'm1', threadId: 't1', rfcMessageId: '<m1@test>' };
          },
          fetchNew: async () => ({ messages: [], cursor: '1' }),
          verify: async () => ({ email: 'x' }),
          listSendAs: async () => [],
     };
     setMailboxDriverFactory(async () => driver);
     return sent;
}

/**
 * Campaign with two mails, one mailbox in the pool and one recipient.
 *
 * @param sendAs - "Send as" alias of the mailbox, or null.
 * @returns Fixtures.
 */
async function setup(sendAs: string | null = null) {
     const db = getDb();
     const owner = await createUser({ role: 'OWNER' });
     const sender = await createUser();
     const viewer = await createUser();
     const outsider = await createUser();
     const ws = await call<any>('createOutreachWorkspace', { name: 'FrostBase', privacy_url: 'https://frostbase.pl/prywatnosc' }, owner);
     await call('updateOutreachWorkspace', { id: ws.id, data: { legal_footer: 'INTR Sp. z o.o.' } }, owner);
     await call('addOutreachMember', { workspaceId: ws.id, email: sender.email, role: 'sender' }, owner);
     await call('addOutreachMember', { workspaceId: ws.id, email: viewer.email, role: 'viewer' }, owner);
     const mailbox = await db.outreach_mailboxes.create({ data: { workspace_id: ws.id, provider: 'gmail', email: 'biuro@centrum.example', send_as: sendAs, display_name: 'Sebastian', credentials: 'v1:a:b:c', signature: 'Sebastian, FrostBase' } });
     const { id } = await call<any>('createOutreachSequence', { workspaceId: ws.id, name: 'Firmy HVAC' }, sender);
     await call('saveOutreachSteps', { sequenceId: id, steps: STEPS }, sender);
     await call('updateOutreachSequence', { id, data: { mailbox_ids: [mailbox.id] } }, sender);
     await call('importOutreachRecipients', { sequenceId: id, rows: [{ company: 'Termo-Instal Bochnia', first_name: 'Marek', last_name: 'Zięba', email: 'biuro@termo.example', variables: { powitanie: 'Dzień dobry Panie Marku' } }] }, sender);
     const enrollment = await db.outreach_enrollments.findFirstOrThrow({ where: { sequence_id: id } });
     return { db, owner, sender, viewer, outsider, ws, mailbox, sequenceId: id, enrollment };
}

test('preview "Od" is the address the mail is sent from, with a "send as" alias', async () => {
     const { sender, viewer, sequenceId } = await setup('kontakt@frostbase.example');
     const sent = stubDriver();
     const preview = await call<any>('previewOutreachStep', { sequenceId, position: 0 }, viewer);
     assert.equal(preview.from, 'Sebastian <kontakt@frostbase.example>');
     await call('sendOutreachStepTest', { sequenceId, position: 0 }, sender);
     assert.deepEqual(sent[0].from, { email: 'kontakt@frostbase.example', name: 'Sebastian' });
     assert.equal(formatAddress(sent[0].from).replace(/"/g, ''), preview.from);
});

test('preview "Od" is the mailbox address when it has no alias', async () => {
     const { sender, viewer, sequenceId } = await setup(null);
     const sent = stubDriver();
     const preview = await call<any>('previewOutreachStep', { sequenceId, position: 0 }, viewer);
     assert.equal(preview.from, 'Sebastian <biuro@centrum.example>');
     await call('sendOutreachStepTest', { sequenceId, position: 0 }, sender);
     assert.equal(sent[0].from.email, 'biuro@centrum.example');
});

test('preview renders an unsaved draft for the chosen company, also before anything is saved', async () => {
     const { db, sender, viewer, ws, sequenceId, enrollment } = await setup();
     const draft = { subject: 'Nowy temat dla {{company}}', body: '{{powitanie|Dzień dobry}},\nnowa treść.' };
     const preview = await call<any>('previewOutreachStep', { sequenceId, position: 0, contactId: enrollment.contact_id, draft }, viewer);
     assert.equal(preview.subject, 'Nowy temat dla Termo-Instal Bochnia');
     assert.equal(preview.message, 'Dzień dobry Panie Marku,\nnowa treść.\n\nSebastian, FrostBase');
     assert.match(preview.body, /INTR Sp\. z o\.o\./);
     assert.ok(!preview.message.includes('INTR'), 'the legal block is not part of the message shown in the editor');
     assert.equal((await db.outreach_steps.findFirstOrThrow({ where: { sequence_id: sequenceId, position: 0 } })).subject, STEPS[0].subject, 'a preview saves nothing');

     const fresh = await call<any>('createOutreachSequence', { workspaceId: ws.id, name: 'Pusta' }, sender);
     const empty = await call<any>('previewOutreachStep', { sequenceId: fresh.id, position: 0, draft: { subject: 'Temat {{company|Państwa firmy}}', body: 'Treść' } }, sender);
     assert.equal(empty.subject, 'Temat Sala Przykładowa');
     assert.equal(empty.from, null);
     await expectStatus(call('previewOutreachStep', { sequenceId: fresh.id, position: 0 }, sender), 404);
     await expectStatus(call('previewOutreachStep', { sequenceId, position: 0, draft: { subject: 'a\nb', body: 'x' } }, sender), 400);
     await expectStatus(call('previewOutreachStep', { sequenceId, position: 0, draft: { subject: 's', body: 'x'.repeat(10001) } }, sender), 400);
});

test('preview of a draft is rendered only for recipients of the campaign', async () => {
     const { db, sender, viewer, sequenceId, enrollment } = await setup();
     const company = await db.crm_companies.create({ data: { name: 'Spoza kampanii' } });
     const stranger = await db.crm_contacts.create({ data: { company_id: company.id, first_name: 'Jan', last_name: 'Obcy', email: 'jan@obcy.example', position: 'Prezes' } });
     const draft = { subject: '{{email}} {{full_name}}', body: '{{position}} {{company}}' };
     for (const user of [viewer, sender]) await expectStatus(call('previewOutreachStep', { sequenceId, position: 0, contactId: stranger.id, draft }, user), 404);
     const own = await call<any>('previewOutreachStep', { sequenceId, position: 0, contactId: enrollment.contact_id, draft }, viewer);
     assert.equal(own.subject, 'biuro@termo.example Marek Zięba');
});

test('test mail: goes only to the caller, whatever address is passed in', async () => {
     const { db, sender, sequenceId, enrollment } = await setup('kontakt@frostbase.example');
     const sent = stubDriver();
     const args = { sequenceId, position: 0, contactId: enrollment.contact_id, to: 'obcy@example.com', email: 'obcy@example.com', recipients: ['obcy@example.com'], cc: 'obcy@example.com' };
     const res = await call<any>('sendOutreachStepTest', args, sender);
     assert.deepEqual(res, { to: sender.email });
     assert.equal(sent.length, 1);
     assert.equal(sent[0].to.email, sender.email);
     assert.equal(sent[0].subject, '[Test] Wycena dla Termo-Instal Bochnia');
     assert.match(sent[0].text, /^Dzień dobry Panie Marku,\nile zajmuje u Państwa wycena\?\n\nSebastian, FrostBase\n\n--\nINTR Sp\. z o\.o\./);
     assert.ok(!JSON.stringify(sent[0]).includes('obcy@example.com'));
     assert.ok(!JSON.stringify(sent[0]).includes('biuro@termo.example'), 'the company address is nowhere in the test mail');
     assert.equal(sent[0].inReplyTo ?? null, null);
     assert.equal(sent[0].threadId ?? null, null);

     const audit = await db.outreach_audit_log.findFirstOrThrow({ where: { action: 'sequence.test_sent' } });
     assert.equal((audit.details as any).to, sender.email);
});

test('test mail: writes no message and leaves the recipient as it was', async () => {
     const { db, sender, sequenceId, enrollment } = await setup();
     stubDriver();
     const contactBefore = await db.crm_contacts.findUniqueOrThrow({ where: { id: enrollment.contact_id } });
     await call('sendOutreachStepTest', { sequenceId, position: 0, contactId: enrollment.contact_id }, sender);
     await call('sendOutreachStepTest', { sequenceId, position: 1 }, sender);
     assert.equal(await db.outreach_messages.count(), 0);
     assert.deepEqual(await db.outreach_enrollments.findUniqueOrThrow({ where: { id: enrollment.id } }), enrollment);
     assert.deepEqual(await db.crm_contacts.findUniqueOrThrow({ where: { id: enrollment.contact_id } }), contactBefore);
     assert.equal((await db.outreach_sequences.findUniqueOrThrow({ where: { id: sequenceId } })).status, 'draft');
});

test('test mail: a reminder is sent as a new message with the sample company', async () => {
     const { sender, sequenceId } = await setup();
     const sent = stubDriver();
     await call('sendOutreachStepTest', { sequenceId, position: 1 }, sender);
     assert.equal(sent[0].subject, '[Test] Wycena, przypomnienie');
     assert.equal(sent[0].inReplyTo ?? null, null);
     assert.equal(sent[0].unsubscribeUrl ?? null, null, 'a test carries no one-click unsubscribe header');
});

test('test mail: needs the sender role', async () => {
     const { owner, viewer, outsider, sequenceId } = await setup();
     const sent = stubDriver();
     await expectStatus(call('sendOutreachStepTest', { sequenceId, position: 0 }, viewer), 403);
     await expectStatus(call('sendOutreachStepTest', { sequenceId, position: 0 }, outsider), 404);
     await expectStatus(call('sendOutreachStepTest', { sequenceId, position: 0 }, null), 401);
     assert.equal(sent.length, 0);
     await call('sendOutreachStepTest', { sequenceId, position: 0 }, owner);
     assert.equal(sent[0].to.email, owner.email);
});

test('test mail: says what is missing instead of sending', async () => {
     const { db, sender, ws, mailbox, sequenceId } = await setup();
     const sent = stubDriver();
     await expectStatus(call('sendOutreachStepTest', { sequenceId, position: 5 }, sender), 404);
     const company = await db.crm_companies.create({ data: { name: 'Spoza kampanii' } });
     const stranger = await db.crm_contacts.create({ data: { company_id: company.id, first_name: 'Jan', last_name: 'Obcy', email: 'jan@obcy.example' } });
     await expectStatus(call('sendOutreachStepTest', { sequenceId, position: 0, contactId: stranger.id }, sender), 404);

     const noPool = await call<any>('createOutreachSequence', { workspaceId: ws.id, name: 'Bez skrzynki' }, sender);
     await call('saveOutreachSteps', { sequenceId: noPool.id, steps: [STEPS[0]] }, sender);
     await expectStatus(call('sendOutreachStepTest', { sequenceId: noPool.id, position: 0 }, sender), 400);

     await db.outreach_mailboxes.update({ where: { id: mailbox.id }, data: { status: 'disconnected' } });
     await expectStatus(call('sendOutreachStepTest', { sequenceId, position: 0 }, sender), 400);
     assert.equal(sent.length, 0);
});

test('test mail: a revoked mailbox is reported and marked as disconnected', async () => {
     const { db, sender, mailbox, sequenceId } = await setup();
     stubDriver(new MailboxAuthError('Dostęp do skrzynki wygasł'));
     await expectStatus(call('sendOutreachStepTest', { sequenceId, position: 0 }, sender), 400);
     assert.equal((await db.outreach_mailboxes.findUniqueOrThrow({ where: { id: mailbox.id } })).status, 'disconnected');
     assert.equal(await db.outreach_audit_log.count({ where: { action: 'sequence.test_sent' } }), 0);
});
