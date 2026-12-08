/**
 * Outreach recipients (NG-89): enrolling CRM contacts, skip rules (no e-mail,
 * suppression by address and domain, duplicates, consent for offers), pasted
 * lists creating CRM rows, variables, pause, removal and consent refusal.
 *
 * @module tests/db/outreach-enrollments
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, getDb } from './harness';

useTestDatabase();
process.env.NEXTAUTH_SECRET ??= 'test-secret-for-outreach';

/**
 * Space with a sender and viewer, two sequences and four CRM contacts.
 *
 * @returns Fixtures.
 */
async function setup() {
     const db = getDb();
     const owner = await createUser({ role: 'OWNER' });
     const sender = await createUser();
     const viewer = await createUser();
     const ws = await call<any>('createOutreachWorkspace', { name: 'HeyWesele' }, owner);
     await call('addOutreachMember', { workspaceId: ws.id, email: sender.email, role: 'sender' }, owner);
     await call('addOutreachMember', { workspaceId: ws.id, email: viewer.email, role: 'viewer' }, owner);
     const consent = await call<any>('createOutreachSequence', { workspaceId: ws.id, name: 'E3 zgoda' }, sender);
     const offer = await call<any>('createOutreachSequence', { workspaceId: ws.id, name: 'E3 oferta', kind: 'offer' }, sender);
     const company = await db.crm_companies.create({ data: { name: 'Sala Pod Lipami' } });
     const mk = (first_name: string, email: string | null, consent_status = 'none') => db.crm_contacts.create({ data: { company_id: company.id, first_name, last_name: 'X', email, consent_status } });
     const anna = await mk('Anna', 'anna@lipy.pl');
     const ola = await mk('Ola', 'ola@lipy.pl', 'granted');
     const noMail = await mk('Bez', null);
     const blocked = await mk('Blok', 'kto@spam.pl');
     return { db, owner, sender, viewer, ws, consent, offer, anna, ola, noMail, blocked };
}

test('enrollments: skip rules, variables, pause, remove', async () => {
     const { db, sender, viewer, ws, consent, offer, anna, ola, noMail, blocked } = await setup();
     await db.outreach_suppressions.create({ data: { workspace_id: null, value: 'spam.pl', kind: 'domain', reason: 'manual' } });

     const contacts = [anna, ola, noMail, blocked].map((c) => ({ contactId: c.id, variables: { link: `https://heywesele.pl/?utm=${c.first_name}` } }));
     await expectStatus(call('enrollOutreachContacts', { sequenceId: consent.id, contacts }, viewer), 403);
     await expectStatus(call('enrollOutreachContacts', { sequenceId: consent.id, contacts: [{ contactId: anna.id, variables: { 'bad name': 'x' } }] }, sender), 400);

     const res = await call<any>('enrollOutreachContacts', { sequenceId: consent.id, contacts: [...contacts, contacts[0]] }, sender);
     assert.equal(res.added, 2);
     assert.deepEqual(res.skipped.map((s: any) => s.reason).sort(), ['already_enrolled', 'no_email', 'suppressed']);

     // Offer sequences only take contacts with consent
     const off = await call<any>('enrollOutreachContacts', { sequenceId: offer.id, contacts: contacts.slice(0, 2) }, sender);
     assert.equal(off.added, 1);
     assert.deepEqual(off.skipped.map((s: any) => s.reason), ['no_consent']);

     const options = await call<any[]>('getOutreachContactOptions', { sequenceId: consent.id }, sender);
     const byName = new Map(options.map((o) => [o.first_name, o]));
     assert.equal(byName.get('Anna').enrolled, true);
     assert.equal(byName.get('Blok').suppressed, true);
     await expectStatus(call('getOutreachContactOptions', { sequenceId: consent.id }, viewer), 403);

     const rows = await call<any[]>('getOutreachEnrollments', consent.id, viewer);
     assert.deepEqual(rows.map((r) => [r.contact.first_name, r.status, r.variables.link]), [['Anna', 'active', 'https://heywesele.pl/?utm=Anna'], ['Ola', 'active', 'https://heywesele.pl/?utm=Ola']]);
     const seq = await call<any>('getOutreachSequence', consent.id, viewer);
     assert.equal(seq.enrollments.active, 2);

     const annaRow = rows[0];
     await call('updateOutreachEnrollment', { id: annaRow.id, data: { variables: { link: 'nowy' }, status: 'paused' } }, sender);
     const updated = await db.outreach_enrollments.findUniqueOrThrow({ where: { id: annaRow.id } });
     assert.equal(updated.status, 'paused');
     assert.deepEqual(updated.variables, { link: 'nowy' });

     // A recipient with a sent e-mail cannot be removed
     await db.outreach_messages.create({ data: { enrollment_id: rows[1].id, direction: 'out' } });
     await expectStatus(call('removeOutreachEnrollment', rows[1].id, sender), 400);
     await call('removeOutreachEnrollment', annaRow.id, sender);
     assert.equal(await db.outreach_enrollments.count({ where: { sequence_id: consent.id } }), 1);

     // Refusal: suppression + stop sequences in this space
     await call('setOutreachContactConsent', { workspaceId: ws.id, contactId: ola.id, status: 'refused' }, sender);
     assert.equal((await db.outreach_enrollments.findFirstOrThrow({ where: { contact_id: ola.id, sequence_id: consent.id } })).status, 'unsubscribed');
     assert.equal(await db.outreach_suppressions.count({ where: { workspace_id: ws.id, value: 'ola@lipy.pl', reason: 'refused' } }), 1);
     assert.equal((await db.crm_contacts.findUniqueOrThrow({ where: { id: ola.id } })).consent_status, 'refused');
});

test('enrollments: pasted list creates CRM rows and reuses existing ones', async () => {
     const { db, sender, consent, anna } = await setup();
     const res = await call<any>('importOutreachRecipients', {
          sequenceId: consent.id,
          rows: [
               { company: 'Dwór Nowy', first_name: 'Jan', email: 'jan@dwor.pl', variables: { link: 'a' } },
               { company: 'Dwór Nowy', email: 'biuro@dwor.pl' },
               { company: 'Sala Pod Lipami', email: 'ANNA@lipy.pl' },
               { company: 'Zła', email: 'nie-mail' },
          ],
     }, sender);
     assert.equal(res.added, 3);
     assert.deepEqual(res.skipped.map((s: any) => s.reason), ['no_email']);
     const dwor = await db.crm_companies.findMany({ where: { name: 'Dwór Nowy' }, include: { crm_contacts: true } });
     assert.equal(dwor.length, 1);
     assert.equal(dwor[0].crm_contacts.length, 2);
     assert.ok(await db.outreach_enrollments.findFirst({ where: { sequence_id: consent.id, contact_id: anna.id } }));
});
