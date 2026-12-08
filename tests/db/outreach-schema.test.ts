/**
 * Outreach schema (NG-85): tables, allowed values, cascades and the suppression
 * list's per-space uniqueness, checked against the real migrations.
 *
 * @module tests/db/outreach-schema
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, createUser, getDb } from './harness';

useTestDatabase();

/**
 * Creates a space with one admin, a mailbox, a two-step sequence and a CRM contact.
 *
 * @returns Ids of everything created.
 */
async function seed() {
     const db = getDb();
     const admin = await createUser({ role: 'OWNER' });
     const ws = await db.outreach_workspaces.create({ data: { name: 'HeyWesele', slug: 'heywesele', created_by: admin.id } });
     await db.outreach_members.create({ data: { workspace_id: ws.id, user_id: admin.id, role: 'admin' } });
     const mailbox = await db.outreach_mailboxes.create({ data: { workspace_id: ws.id, provider: 'gmail', email: 'seb@heywesele.pl' } });
     const seq = await db.outreach_sequences.create({ data: { workspace_id: ws.id, name: 'E3' } });
     await db.outreach_sequence_mailboxes.create({ data: { sequence_id: seq.id, mailbox_id: mailbox.id } });
     const step1 = await db.outreach_steps.create({ data: { sequence_id: seq.id, position: 0, subject: 'Pytanie', body: 'Dzień dobry {{first_name}}' } });
     await db.outreach_steps.create({ data: { sequence_id: seq.id, position: 1, delay_days: 5, subject: 'Re: Pytanie', body: 'Przypominam', mode: 'reply' } });
     const company = await db.crm_companies.create({ data: { name: 'Sala Pod Lipami' } });
     const contact = await db.crm_contacts.create({ data: { company_id: company.id, first_name: 'Anna', last_name: 'Nowak', email: 'anna@sala.pl' } });
     return { db, admin, ws, mailbox, seq, step1, company, contact };
}

test('outreach schema: defaults, enrollment with messages, cascades', async () => {
     const { db, ws, mailbox, seq, step1, contact } = await seed();

     assert.equal(contact.consent_status, 'none');
     assert.equal(mailbox.daily_limit, 30);
     assert.equal(mailbox.status, 'active');
     assert.equal(seq.status, 'draft');
     assert.equal(seq.kind, 'consent_request');

     const enrollment = await db.outreach_enrollments.create({ data: { sequence_id: seq.id, contact_id: contact.id, mailbox_id: mailbox.id, variables: { link: 'https://heywesele.pl/?utm_source=sala' } } });
     assert.equal(enrollment.status, 'active');
     assert.equal(enrollment.next_step, 0);
     await db.outreach_messages.create({ data: { enrollment_id: enrollment.id, step_id: step1.id, mailbox_id: mailbox.id, direction: 'out', thread_id: 't1' } });

     // A contact can be in a sequence only once
     await assert.rejects(db.outreach_enrollments.create({ data: { sequence_id: seq.id, contact_id: contact.id } }));

     // Removing the mailbox keeps the history, without the link
     await db.outreach_mailboxes.delete({ where: { id: mailbox.id } });
     const kept = await db.outreach_enrollments.findUniqueOrThrow({ where: { id: enrollment.id }, include: { outreach_messages: true } });
     assert.equal(kept.mailbox_id, null);
     assert.equal(kept.outreach_messages.length, 1);
     assert.equal(kept.outreach_messages[0].mailbox_id, null);

     // Removing the CRM contact removes its enrollments and messages
     await db.crm_contacts.delete({ where: { id: contact.id } });
     assert.equal(await db.outreach_enrollments.count(), 0);
     assert.equal(await db.outreach_messages.count(), 0);

     // Removing the space removes everything in it
     await db.outreach_audit_log.create({ data: { workspace_id: ws.id, action: 'workspace.created' } });
     await db.outreach_workspaces.delete({ where: { id: ws.id } });
     for (const count of [db.outreach_members.count(), db.outreach_sequences.count(), db.outreach_steps.count(), db.outreach_audit_log.count()]) {
          assert.equal(await count, 0);
     }
});

test('outreach schema: database rejects values outside the allowed sets', async () => {
     const { db, ws, admin, seq, contact } = await seed();
     const other = await createUser();

     await assert.rejects(db.outreach_members.create({ data: { workspace_id: ws.id, user_id: other.id, role: 'owner' } }));
     await assert.rejects(db.outreach_members.create({ data: { workspace_id: ws.id, user_id: admin.id, role: 'viewer' } }), 'duplicate member');
     await assert.rejects(db.outreach_mailboxes.create({ data: { workspace_id: ws.id, provider: 'resend', email: 'x@a.pl' } }));
     await assert.rejects(db.outreach_mailboxes.create({ data: { workspace_id: ws.id, provider: 'smtp', email: 'y@a.pl', window_start_hour: 16, window_end_hour: 8 } }));
     await assert.rejects(db.outreach_mailboxes.create({ data: { workspace_id: ws.id, provider: 'smtp', email: 'z@a.pl', daily_limit: 0 } }));
     await assert.rejects(db.outreach_sequences.create({ data: { workspace_id: ws.id, name: 'X', kind: 'newsletter' } }));
     await assert.rejects(db.outreach_sequences.create({ data: { workspace_id: ws.id, name: 'X', min_gap_seconds: 600, max_gap_seconds: 60 } }));
     await assert.rejects(db.outreach_steps.create({ data: { sequence_id: seq.id, position: 0, subject: 'dup', body: 'dup' } }), 'duplicate position');
     await assert.rejects(db.outreach_steps.create({ data: { sequence_id: seq.id, position: 5, subject: 's', body: 'b', mode: 'forward' } }));
     await assert.rejects(db.outreach_enrollments.create({ data: { sequence_id: seq.id, contact_id: contact.id, status: 'sent' } }));
     await assert.rejects(db.crm_contacts.update({ where: { id: contact.id }, data: { consent_status: 'maybe' } }));
     await assert.rejects(db.outreach_suppressions.create({ data: { value: 'Anna@Sala.pl', reason: 'manual' } }), 'value must be lower case');
     await assert.rejects(db.outreach_suppressions.create({ data: { value: 'anna@sala.pl', reason: 'spam' } }));

     const granted = await db.crm_contacts.update({ where: { id: contact.id }, data: { consent_status: 'granted', consent_at: new Date(), consent_source: 'reply' } });
     assert.equal(granted.consent_status, 'granted');
});

test('outreach schema: suppression is unique per space, and once on the global list', async () => {
     const { db, ws } = await seed();
     const other = await db.outreach_workspaces.create({ data: { name: 'FrostBase', slug: 'frostbase' } });

     await db.outreach_suppressions.create({ data: { workspace_id: ws.id, value: 'anna@sala.pl', reason: 'unsubscribed' } });
     await db.outreach_suppressions.create({ data: { workspace_id: other.id, value: 'anna@sala.pl', reason: 'refused' } });
     await assert.rejects(db.outreach_suppressions.create({ data: { workspace_id: ws.id, value: 'anna@sala.pl', reason: 'manual' } }));

     await db.outreach_suppressions.create({ data: { value: 'sala.pl', kind: 'domain', reason: 'manual' } });
     await assert.rejects(db.outreach_suppressions.create({ data: { value: 'sala.pl', kind: 'domain', reason: 'bounced' } }));
     assert.equal(await db.outreach_suppressions.count(), 3);
});
