/**
 * Outreach sequences (NG-88): steps editor rules, mailbox pool limited to the
 * space, start conditions, preview with contact data and footer, delete vs archive.
 *
 * @module tests/db/outreach-sequences
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, getDb } from './harness';

useTestDatabase();
process.env.NEXTAUTH_SECRET ??= 'test-secret-for-outreach';

const E3_STEPS = [
     { subject: 'Pytanie o zgodę: {{company}}', body: 'Dzień dobry {{first_name|Państwu}},\nczy możemy przesłać ofertę? {{link}}', delay_days: 0, mode: 'new_thread' },
     { subject: 'Pytanie o zgodę: {{company}}', body: 'Przypominam się z pytaniem.', delay_days: 5, mode: 'reply' },
];

/**
 * Space with sender and viewer, one mailbox, one CRM contact.
 *
 * @returns Fixtures.
 */
async function setup() {
     const db = getDb();
     const owner = await createUser({ role: 'OWNER' });
     const sender = await createUser();
     const viewer = await createUser();
     const ws = await call<any>('createOutreachWorkspace', { name: 'HeyWesele', privacy_url: 'https://heywesele.pl/polityka' }, owner);
     await call('updateOutreachWorkspace', { id: ws.id, data: { legal_footer: 'INTR Sp. z o.o.' } }, owner);
     await call('addOutreachMember', { workspaceId: ws.id, email: sender.email, role: 'sender' }, owner);
     await call('addOutreachMember', { workspaceId: ws.id, email: viewer.email, role: 'viewer' }, owner);
     const mailbox = await db.outreach_mailboxes.create({ data: { workspace_id: ws.id, provider: 'gmail', email: 'seb@heywesele.pl', display_name: 'Seb', credentials: 'v1:a:b:c', signature: 'Seb, HeyWesele' } });
     const company = await db.crm_companies.create({ data: { name: 'Sala Pod Lipami' } });
     const contact = await db.crm_contacts.create({ data: { company_id: company.id, first_name: 'Anna', last_name: 'Nowak', email: 'anna@lipy.pl' } });
     return { db, owner, sender, viewer, ws, mailbox, contact };
}

test('sequences: create, steps, pool, preview, start', async () => {
     const { db, owner, sender, viewer, ws, mailbox, contact } = await setup();
     await expectStatus(call('createOutreachSequence', { workspaceId: ws.id, name: 'E3' }, viewer), 403);
     const { id } = await call<any>('createOutreachSequence', { workspaceId: ws.id, name: 'E3 sale weselne' }, sender);

     assert.deepEqual(await call('saveOutreachSteps', { sequenceId: id, steps: E3_STEPS }, sender), { count: 2 });
     await expectStatus(call('setOutreachSequenceStatus', { id, status: 'active' }, sender), 400); // no mailbox yet
     await call('updateOutreachSequence', { id, data: { mailbox_ids: [mailbox.id], min_gap_seconds: 60, max_gap_seconds: 300 } }, sender);

     const seq = await call<any>('getOutreachSequence', id, viewer);
     assert.equal(seq.step_count, 2);
     assert.deepEqual(seq.mailbox_ids, [mailbox.id]);
     assert.deepEqual(seq.steps.map((s: any) => [s.position, s.delay_days, s.mode]), [[0, 0, 'new_thread'], [1, 5, 'reply']]);

     const sample = await call<any>('previewOutreachStep', { sequenceId: id, position: 0 }, viewer);
     assert.equal(sample.subject, 'Pytanie o zgodę: Sala Przykładowa');
     const real = await call<any>('previewOutreachStep', { sequenceId: id, position: 0, contactId: contact.id, variables: { link: 'https://heywesele.pl/?utm_source=lipy' } }, viewer);
     assert.equal(real.subject, 'Pytanie o zgodę: Sala Pod Lipami');
     assert.equal(real.to, 'anna@lipy.pl');
     assert.equal(real.from, 'Seb <seb@heywesele.pl>');
     assert.deepEqual(real.missing, []);
     assert.match(real.body, /^Dzień dobry Anna,\nczy możemy przesłać ofertę\? https:\/\/heywesele\.pl\/\?utm_source=lipy\n\nSeb, HeyWesele\n\n--\nINTR Sp\. z o\.o\.\nInformacja o przetwarzaniu danych: https:\/\/heywesele\.pl\/polityka\nNie chcesz więcej wiadomości\? .+\/u\/preview\./);
     const missing = await call<any>('previewOutreachStep', { sequenceId: id, position: 0, contactId: contact.id }, viewer);
     assert.deepEqual(missing.missing, ['link']);

     await expectStatus(call('setOutreachSequenceStatus', { id, status: 'active' }, viewer), 403);
     assert.equal((await call<any>('setOutreachSequenceStatus', { id, status: 'active' }, sender)).status, 'active');
     const list = await call<any[]>('getOutreachSequences', ws.id, viewer);
     assert.deepEqual(list.map((s) => [s.name, s.status, s.step_count]), [['E3 sale weselne', 'active', 2]]);
     const actions = (await call<any[]>('getOutreachAuditLog', ws.id, owner)).map((e) => e.action);
     assert.ok(actions.includes('sequence.started'));

     // Shrinking the sequence keeps step 0's row and drops step 1
     const firstId = seq.steps[0].id;
     await call('saveOutreachSteps', { sequenceId: id, steps: [E3_STEPS[0]] }, sender);
     const after = await db.outreach_steps.findMany({ where: { sequence_id: id } });
     assert.deepEqual(after.map((s) => s.id), [firstId]);

     // A paused mailbox pool cannot start
     await call('setOutreachSequenceStatus', { id, status: 'paused' }, sender);
     await db.outreach_mailboxes.update({ where: { id: mailbox.id }, data: { status: 'paused' } });
     await expectStatus(call('setOutreachSequenceStatus', { id, status: 'active' }, sender), 400);
});

test('sequences: step validation and mailbox pool limited to the space', async () => {
     const { db, owner, sender, ws } = await setup();
     const { id } = await call<any>('createOutreachSequence', { workspaceId: ws.id, name: 'X' }, sender);
     const bad = [
          [],
          [{ subject: '', body: 'b' }],
          [{ subject: 's', body: '' }],
          [{ subject: 'a\nBcc: x', body: 'b' }],
          [{ subject: 's', body: 'b' }, { subject: 's', body: 'b', delay_days: 0 }],
          [{ subject: 's', body: 'b' }, { subject: 's', body: 'b', delay_days: 99 }],
          Array.from({ length: 8 }, () => ({ subject: 's', body: 'b', delay_days: 1 })),
     ];
     for (const steps of bad) await expectStatus(call('saveOutreachSteps', { sequenceId: id, steps }, sender), 400);
     // First step is always a new thread, whatever the client sent
     await call('saveOutreachSteps', { sequenceId: id, steps: [{ subject: 's', body: 'b', mode: 'reply', delay_days: 3 }] }, sender);
     const [step] = await db.outreach_steps.findMany({ where: { sequence_id: id } });
     assert.deepEqual([step.mode, step.delay_days], ['new_thread', 0]);

     const other = await call<any>('createOutreachWorkspace', { name: 'FrostBase' }, owner);
     const foreign = await db.outreach_mailboxes.create({ data: { workspace_id: other.id, provider: 'gmail', email: 'x@frostbase.pl' } });
     await expectStatus(call('updateOutreachSequence', { id, data: { mailbox_ids: [foreign.id] } }, sender), 400);
     await expectStatus(call('updateOutreachSequence', { id, data: { kind: 'newsletter' } }, sender), 400);
     await expectStatus(call('updateOutreachSequence', { id, data: { min_gap_seconds: 5 } }, sender), 400);
});

test('sequences: delete only before anything was sent, archive afterwards', async () => {
     const { db, sender, ws, mailbox, contact } = await setup();
     const a = await call<any>('createOutreachSequence', { workspaceId: ws.id, name: 'A' }, sender);
     await call('deleteOutreachSequence', a.id, sender);
     const b = await call<any>('createOutreachSequence', { workspaceId: ws.id, name: 'B' }, sender);
     const enrollment = await db.outreach_enrollments.create({ data: { sequence_id: b.id, contact_id: contact.id, mailbox_id: mailbox.id } });
     await db.outreach_messages.create({ data: { enrollment_id: enrollment.id, direction: 'out' } });
     await expectStatus(call('deleteOutreachSequence', b.id, sender), 400);
     await call('setOutreachSequenceStatus', { id: b.id, status: 'archived' }, sender);
     await expectStatus(call('saveOutreachSteps', { sequenceId: b.id, steps: [{ subject: 's', body: 'b' }] }, sender), 400);
     assert.equal((await call<any[]>('getOutreachSequences', ws.id, sender)).length, 1);
});
