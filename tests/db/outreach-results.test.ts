/**
 * Results of campaigns on the database (NG-112): every recipient is in exactly
 * one group, the campaign list and the results tab show the same numbers, what
 * happened to each recipient, and the matters that wait for a person.
 *
 * @module tests/db/outreach-results
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, getDb } from './harness';
import { sequenceResults, workspaceAttention } from '../../src/server/outreach/results';
import { addSuppression, stopEnrollmentsFor } from '../../src/server/outreach/suppression';
import type { TxtResolver } from '../../src/server/outreach/dns';
import type { OutreachCampaignResults, OutreachSequenceResults, OutreachSequenceSummary } from '../../src/app/types/outreachTypes';

useTestDatabase();
process.env.NEXTAUTH_SECRET ??= 'test-secret-for-outreach';

/** Wednesday 30.12.2026, 09:00 in Warsaw. */
const NOW = new Date('2026-12-30T08:00:00Z');

/** DNS with SPF and DMARC but no DKIM key. */
const NO_DKIM: TxtResolver = async (name) => {
     if (name.startsWith('_dmarc.')) return [['v=DMARC1; p=none;']];
     if (name.includes('._domainkey.')) throw new Error('ENOTFOUND');
     return [['v=spf1 include:_spf.google.com ~all']];
};
/** DNS with all three records. */
const WITH_DKIM: TxtResolver = async (name) => (name.includes('._domainkey.') ? [['v=DKIM1; k=rsa; p=abc']] : await NO_DKIM(name));

const NAMES = ['Białka Air', 'Klima Południe', 'Klimatop Oświęcim', 'Eko Chłód', 'Frigo Beskid', 'Termo-Instal Bochnia'];

/**
 * Space with a sender and a viewer, one mailbox and a one-mail campaign with
 * one recipient per name in {@link NAMES}.
 *
 * @returns Fixtures; `enrollment(name)` finds a recipient by its company.
 */
async function setup() {
     const db = getDb();
     const owner = await createUser({ role: 'OWNER' });
     const sender = await createUser();
     const viewer = await createUser();
     const ws = await call<any>('createOutreachWorkspace', { name: 'FrostBase', privacy_url: 'https://frostbase.pl/polityka' }, owner);
     await call('addOutreachMember', { workspaceId: ws.id, email: sender.email, role: 'sender' }, owner);
     await call('addOutreachMember', { workspaceId: ws.id, email: viewer.email, role: 'viewer' }, owner);
     const mailbox = await db.outreach_mailboxes.create({ data: { workspace_id: ws.id, provider: 'gmail', email: 'kontakt@frostbase.example', credentials: 'v1:a:b:c', daily_limit: 20 } });
     const { id } = await call<any>('createOutreachSequence', { workspaceId: ws.id, name: 'Firmy HVAC' }, sender);
     await call('saveOutreachSteps', { sequenceId: id, steps: [{ subject: 'Wycena', body: 'Czy mogę przesłać ofertę?', delay_days: 0, mode: 'new_thread' }] }, sender);
     await call('updateOutreachSequence', { id, data: { mailbox_ids: [mailbox.id] } }, sender);
     const contacts = [];
     for (const [i, name] of NAMES.entries()) {
          const company = await db.crm_companies.create({ data: { name } });
          contacts.push(await db.crm_contacts.create({ data: { company_id: company.id, first_name: 'Anna', last_name: 'Nowak', email: `biuro@firma${i}.example` } }));
     }
     await call('enrollOutreachContacts', { sequenceId: id, contacts: contacts.map((c) => ({ contactId: c.id })) }, sender);
     const rows = await db.outreach_enrollments.findMany({ where: { sequence_id: id }, include: { crm_contacts: { include: { crm_companies: true } } } });
     /** @param name - Company. @returns Its enrollment. */
     const enrollment = (name: string) => rows.find((r) => r.crm_contacts.crm_companies.name === name)!;
     return { db, owner, sender, viewer, ws, mailbox, id, enrollment };
}

type Fixtures = Awaited<ReturnType<typeof setup>>;

/**
 * Records the first mail of the campaign as sent to a recipient.
 *
 * @param f - Fixtures.
 * @param name - Company.
 * @param status - Enrollment status after the mail.
 */
// The mail is inside the 24 hours that count against today's limit of the mailbox
async function mailed(f: Fixtures, name: string, status = 'finished') {
     const e = f.enrollment(name);
     await f.db.outreach_messages.create({ data: { enrollment_id: e.id, mailbox_id: f.mailbox.id, direction: 'out', kind: 'step', created_at: new Date('2026-12-29T15:30:00Z') } });
     await f.db.outreach_enrollments.update({ where: { id: e.id }, data: { status, mailbox_id: f.mailbox.id, next_step: 1, next_send_at: null } });
}

/**
 * Records an answer of a recipient.
 *
 * @param f - Fixtures.
 * @param name - Company.
 * @param snippet - Start of the answer.
 * @param at - When it came.
 */
async function answered(f: Fixtures, name: string, snippet: string, at: string) {
     await mailed(f, name, 'replied');
     await f.db.outreach_messages.create({ data: { enrollment_id: f.enrollment(name).id, mailbox_id: f.mailbox.id, direction: 'in', kind: 'reply', snippet, created_at: new Date(at) } });
}

/**
 * Started campaign with one recipient in every state: consent, an answer to
 * handle, an answer followed by an unsubscribe, a bounce, mailed without an
 * answer, and one still queued.
 *
 * @returns Fixtures.
 */
async function mixedCampaign() {
     const f = await setup();
     await call('setOutreachSequenceStatus', { id: f.id, status: 'active' }, f.sender);
     await answered(f, 'Białka Air', 'Tak, proszę przesłać.', '2026-12-29T14:22:00Z');
     await call('setOutreachContactConsent', { workspaceId: f.ws.id, contactId: f.enrollment('Białka Air').contact_id, status: 'granted' }, f.sender);
     await answered(f, 'Klima Południe', 'A ile to kosztuje?', '2026-12-30T07:12:00Z');
     // Answered, then used the unsubscribe link: the enrollment stays "replied", the address lands on the block list
     await answered(f, 'Klimatop Oświęcim', 'Proszę o kontakt', '2026-12-29T09:00:00Z');
     await addSuppression(f.db, { workspaceId: f.ws.id, value: 'biuro@firma2.example', reason: 'unsubscribed' });
     await stopEnrollmentsFor(f.db, f.ws.id, 'biuro@firma2.example', 'unsubscribed');
     await mailed(f, 'Eko Chłód', 'bounced');
     await f.db.outreach_messages.create({ data: { enrollment_id: f.enrollment('Eko Chłód').id, mailbox_id: f.mailbox.id, direction: 'in', kind: 'bounce', snippet: 'Address not found', created_at: new Date('2026-12-29T09:31:00Z') } });
     await mailed(f, 'Frigo Beskid');
     return f;
}

/** @param r - Numbers of a campaign. @returns Sum of its groups. */
const sum = (r: OutreachCampaignResults) => Object.values(r.groups).reduce((a, b) => a + b, 0);

test('results: every recipient is in exactly one group, also after an answer followed by an unsubscribe', async () => {
     const f = await mixedCampaign();
     const { results } = await call<OutreachSequenceResults>('getOutreachSequenceResults', f.id, f.viewer);

     assert.deepEqual(results.groups, { consent: 1, reply: 1, blocked: 2, sent: 1, queued: 1 });
     assert.equal(results.total, NAMES.length);
     assert.equal(sum(results), results.total);
     assert.equal(results.sent, 5);
     assert.equal(results.replies, 3);
     assert.equal(results.waiting, 1);
});

test('results: the campaign list shows the same numbers as the results tab', async () => {
     const f = await mixedCampaign();
     const tab = await sequenceResults(f.db, await f.db.outreach_sequences.findUniqueOrThrow({ where: { id: f.id } }), NOW);
     const [listed] = await call<OutreachSequenceSummary[]>('getOutreachSequences', f.ws.id, f.viewer);
     const one = await call<OutreachSequenceSummary>('getOutreachSequence', f.id, f.viewer);

     assert.deepEqual(listed.results.groups, tab.results.groups);
     assert.deepEqual(one.results.groups, tab.results.groups);
     assert.equal(sum(listed.results), listed.results.total);
     assert.equal(listed.results.replies, 3);
     // One recipient still waits and the mailbox has hours today, so the list knows when the next mail goes
     assert.equal(tab.results.next_send_at, '2026-12-30T08:00:00.000Z');
     assert.equal(tab.results.last_date, '2026-12-30');
});

test('results: a refusal after an answer moves the recipient to the blocked group, the sum stays', async () => {
     const f = await mixedCampaign();
     await call('setOutreachContactConsent', { workspaceId: f.ws.id, contactId: f.enrollment('Klima Południe').contact_id, status: 'refused' }, f.sender);
     const { results, events } = await call<OutreachSequenceResults>('getOutreachSequenceResults', f.id, f.viewer);
     assert.deepEqual(results.groups, { consent: 1, reply: 0, blocked: 3, sent: 1, queued: 1 });
     assert.equal(sum(results), NAMES.length);
     assert.equal(events.find((e) => e.company === 'Klima Południe')?.kind, 'refused');
});

test('results: "Co się wydarzyło" lists what happened, newest first, and "Następne maile" who is next', async () => {
     const f = await mixedCampaign();
     const tab = await sequenceResults(f.db, await f.db.outreach_sequences.findUniqueOrThrow({ where: { id: f.id } }), NOW);

     assert.deepEqual(tab.events.map((e) => [e.company, e.kind]).sort(), [['Białka Air', 'consent'], ['Eko Chłód', 'bounced'], ['Klima Południe', 'reply'], ['Klimatop Oświęcim', 'unsubscribed']]);
     assert.deepEqual([...tab.events].sort((a, b) => b.at.localeCompare(a.at)), tab.events);
     assert.equal(tab.events.find((e) => e.kind === 'reply')?.snippet, 'A ile to kosztuje?');
     assert.equal(tab.events.find((e) => e.kind === 'reply')?.at, '2026-12-30T07:12:00.000Z');
     assert.equal(tab.events.find((e) => e.kind === 'bounced')?.snippet, 'Address not found');
     // Mailed without an answer and queued recipients are not events
     assert.equal(tab.events.some((e) => e.company === 'Frigo Beskid' || e.company === 'Termo-Instal Bochnia'), false);

     assert.deepEqual(tab.upcoming.map((u) => [u.company, u.at]), [['Termo-Instal Bochnia', '2026-12-30T08:00:00.000Z']]);
     assert.deepEqual(tab.today, { sent: 5, limit: 20 });
     assert.deepEqual(tab.senders, { addresses: ['kontakt@frostbase.example'], start_hour: 8, end_hour: 16 });
});

test('results: a failed sending shows its error, and a recipient that was never mailed shows why', async () => {
     const f = await mixedCampaign();
     // Failed before the first mail, failed after a mail, an address blocked by hand, and a contact that lost its address
     await f.db.outreach_enrollments.update({ where: { id: f.enrollment('Termo-Instal Bochnia').id }, data: { status: 'failed', last_error: 'Skrzynka pierwszego maila została odpięta', next_send_at: null } });
     await f.db.outreach_enrollments.update({ where: { id: f.enrollment('Frigo Beskid').id }, data: { status: 'failed', last_error: 'Kontakt nie ma adresu e-mail' } });
     await addSuppression(f.db, { workspaceId: f.ws.id, value: 'biuro@firma1.example', reason: 'manual' });
     const offer = await call<any>('createOutreachSequence', { workspaceId: f.ws.id, name: 'Oferta', kind: 'offer' }, f.sender);
     await call('enrollOutreachContacts', { sequenceId: offer.id, contacts: [{ contactId: f.enrollment('Białka Air').contact_id }] }, f.sender);
     const noAddress = await f.db.crm_contacts.create({ data: { company_id: f.enrollment('Białka Air').crm_contacts.company_id, first_name: 'Jan', last_name: 'Bez Adresu', consent_status: 'granted' } });
     await f.db.outreach_enrollments.create({ data: { sequence_id: offer.id, contact_id: noAddress.id } });
     await f.db.crm_contacts.update({ where: { id: f.enrollment('Białka Air').contact_id }, data: { consent_status: 'asked' } });

     const tab = await call<OutreachSequenceResults>('getOutreachSequenceResults', f.id, f.viewer);
     const event = (company: string) => tab.events.find((e) => e.company === company);
     assert.deepEqual([event('Termo-Instal Bochnia')?.kind, event('Termo-Instal Bochnia')?.snippet], ['failed', 'Skrzynka pierwszego maila została odpięta']);
     // A failure after a mail keeps the recipient in "mailed, no answer" and still shows the error
     assert.deepEqual([event('Frigo Beskid')?.kind, event('Frigo Beskid')?.snippet], ['failed', 'Kontakt nie ma adresu e-mail']);
     assert.equal(event('Klima Południe')?.kind, 'blocked');
     assert.equal(sum(tab.results), tab.results.total);
     assert.equal(tab.results.groups.sent, 1);

     const offerTab = await call<OutreachSequenceResults>('getOutreachSequenceResults', offer.id, f.viewer);
     assert.deepEqual(offerTab.events.map((e) => e.kind).sort(), ['no_consent', 'no_email']);
     assert.equal(sum(offerTab.results), 2);
});

test('results: a draft has everybody queued and no forecast', async () => {
     const f = await setup();
     const tab = await call<OutreachSequenceResults>('getOutreachSequenceResults', f.id, f.viewer);
     assert.deepEqual(tab.results.groups, { consent: 0, reply: 0, blocked: 0, sent: 0, queued: NAMES.length });
     assert.equal(tab.results.sent, 0);
     assert.equal(tab.results.next_send_at, null);
     assert.deepEqual(tab.events, []);
     assert.deepEqual(tab.upcoming, []);
     assert.equal(tab.senders, null);
});

test('attention: answers to handle, companies waiting for the offer and a domain without DKIM', async () => {
     const f = await mixedCampaign();
     const offer = await call<any>('createOutreachSequence', { workspaceId: f.ws.id, name: 'Oferta po zgodzie', kind: 'offer' }, f.sender);

     assert.deepEqual(await workspaceAttention(f.db, f.ws.id, NOW, NO_DKIM), [
          { kind: 'replies', count: 1, sequence_id: f.id },
          { kind: 'offer', count: 1, sequence_id: offer.id },
          { kind: 'dkim', domain: 'frostbase.example' },
     ]);

     // The company still waits while the offer is a draft, and stops waiting once the offer campaign is started
     await call('enrollOutreachContacts', { sequenceId: offer.id, contacts: [{ contactId: f.enrollment('Białka Air').contact_id }] }, f.sender);
     assert.equal((await workspaceAttention(f.db, f.ws.id, NOW, WITH_DKIM)).some((i) => i.kind === 'offer'), true);
     await f.db.outreach_sequences.update({ where: { id: offer.id }, data: { status: 'active' } });
     assert.deepEqual(await workspaceAttention(f.db, f.ws.id, NOW, WITH_DKIM), [{ kind: 'replies', count: 1, sequence_id: f.id }]);
});

test('attention: nothing waits in a space without answers, consents or DNS problems', async () => {
     const f = await setup();
     assert.deepEqual(await workspaceAttention(f.db, f.ws.id, NOW, WITH_DKIM), []);
});

test('results and attention: viewers read, people outside the space do not', async () => {
     const f = await setup();
     await f.db.outreach_mailboxes.deleteMany({}); // no sender domain, so the call asks no DNS
     const outsider = await createUser();
     assert.deepEqual(await call('getOutreachAttention', f.ws.id, f.viewer), []);
     assert.equal((await call<OutreachSequenceResults>('getOutreachSequenceResults', f.id, f.viewer)).results.total, NAMES.length);
     await expectStatus(call('getOutreachAttention', f.ws.id, outsider), 404);
     await expectStatus(call('getOutreachSequenceResults', f.id, outsider), 404);
     await expectStatus(call('getOutreachAttention', f.ws.id, null), 401);
});
