/**
 * Planned newsletter issues and recipients with a campaign consent (NG-116):
 * a planned issue waits for its hour, goes out once even when two ticks run
 * at the same time, and never goes out once taken back; the hour is Polish
 * time and may not be in the past; contacts who agreed in a campaign get the
 * issue, everyone else (no consent, refusal, suppression list, unsubscribed
 * earlier) does not, and a person in both groups gets one mail.
 *
 * @module tests/db/newsletter-schedule
 */

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, getDb } from './harness';
import { runNewsletterTick } from '../../src/server/newsletter/issues';

useTestDatabase();
process.env.NEXTAUTH_SECRET ??= 'test-secret-for-outreach';

/** Calls made to Resend. */
let calls: Array<{ url: string; body: any }> = [];
const realFetch = globalThis.fetch;

beforeEach(() => {
     calls = [];
     globalThis.fetch = (async (url: string, init: RequestInit) => {
          const body = JSON.parse(String(init.body));
          calls.push({ url: String(url), body });
          const data = Array.isArray(body) ? { data: body.map((_: unknown, i: number) => ({ id: `re-${calls.length}-${i}` })) } : { id: `re-${calls.length}` };
          return new Response(JSON.stringify(data), { status: 200 });
     }) as typeof fetch;
});
afterEach(() => {
     globalThis.fetch = realFetch;
});

/** A year that is always ahead of the clock of the machine. */
const YEAR = new Date().getUTCFullYear() + 1;

/** @returns Addresses the issue mails went to, sorted. */
const mailed = (): string[] => calls.filter((c) => c.url.endsWith('/emails/batch')).flatMap((c) => c.body).map((e: any) => e.to[0]).sort();

/**
 * Space with a list of `count` subscribers, a Resend key and a draft with a body.
 *
 * @param count - Subscribers `p0..pN@example.com`.
 * @param name - Space name (unique per test).
 * @returns Fixtures.
 */
async function setup(count: number, name = 'FrostBase') {
     const owner = await createUser({ role: 'OWNER' });
     const sender = await createUser();
     const viewer = await createUser();
     const ws = await call<any>('createOutreachWorkspace', { name, privacy_url: 'https://frostbase.pl/prywatnosc', legal_footer: 'INTR Sp. z o.o.' }, owner);
     await call('addOutreachMember', { workspaceId: ws.id, email: sender.email, role: 'sender' }, owner);
     await call('addOutreachMember', { workspaceId: ws.id, email: viewer.email, role: 'viewer' }, owner);
     const list = await call<any>('createNewsletterList', { workspaceId: ws.id, data: { name: `Newsletter ${name}`, from_name: name, from_email: 'hej@frostbase.pl' } }, owner);
     await call('saveNewsletterResendKey', { workspaceId: ws.id, apiKey: 're_test_1234567890abcdef' }, owner);
     if (count) await call('importNewsletterSubscribers', { listId: list.id, consentText: 'formularz na frostbase.pl', rows: Array.from({ length: count }, (_, i) => ({ email: `p${i}@example.com` })) }, sender);
     const { id } = await call<any>('createNewsletterIssue', { listId: list.id, subject: 'Styczeń' }, sender);
     await call('updateNewsletterIssue', { listId: list.id, id, data: { body: 'Cześć, oto nowości.' } }, sender);
     return { owner, sender, viewer, ws, list, issueId: id };
}

test('planned issue: waits for its hour, then goes out once although two ticks run together', async () => {
     const { sender, list, issueId } = await setup(3);
     const db = getDb();
     const res = await call<any>('scheduleNewsletterIssue', { listId: list.id, id: issueId, at: `${YEAR}-01-12T09:00` }, sender);
     // 09:00 in Warsaw in January is 08:00 UTC
     assert.equal(res.scheduled_at, `${YEAR}-01-12T08:00:00.000Z`);
     assert.equal(res.recipients, 3);
     let issue = await call<any>('getNewsletterIssue', { listId: list.id, id: issueId }, sender);
     assert.equal(issue.status, 'scheduled');
     assert.equal(issue.scheduled_at, `${YEAR}-01-12T08:00:00.000Z`);
     assert.equal(calls.length, 0);

     // A planned issue is not edited, deleted or sent a second way; it has to be taken back first
     await expectStatus(call('updateNewsletterIssue', { listId: list.id, id: issueId, data: { subject: 'x' } }, sender), 400);
     await expectStatus(call('deleteNewsletterIssue', { listId: list.id, id: issueId }, sender), 400);
     await expectStatus(call('sendNewsletterIssue', { listId: list.id, id: issueId }, sender), 400);
     await expectStatus(call('scheduleNewsletterIssue', { listId: list.id, id: issueId, at: `${YEAR}-01-13T09:00` }, sender), 400);

     const due = new Date(`${YEAR}-01-12T08:00:00Z`);
     await runNewsletterTick(db, { now: new Date(due.getTime() - 60_000) });
     await runNewsletterTick(db, { now: new Date(due.getTime() - 1) });
     assert.equal(calls.length, 0);
     assert.equal(await db.newsletter_deliveries.count(), 0);
     assert.equal((await db.newsletter_issues.findUniqueOrThrow({ where: { id: issueId } })).status, 'scheduled');

     await Promise.all([runNewsletterTick(db, { now: due }), runNewsletterTick(db, { now: due })]);
     assert.deepEqual(mailed(), ['p0@example.com', 'p1@example.com', 'p2@example.com']);
     assert.equal(await db.newsletter_deliveries.count(), 3);
     assert.equal(await db.newsletter_deliveries.count({ where: { status: 'sent' } }), 3);

     // Later ticks send nothing more
     await runNewsletterTick(db, { now: new Date(due.getTime() + 60_000) });
     await runNewsletterTick(db, { now: new Date(due.getTime() + 5 * 60_000) });
     assert.equal(mailed().length, 3);
     issue = await call<any>('getNewsletterIssue', { listId: list.id, id: issueId }, sender);
     assert.equal(issue.status, 'sent');
     assert.equal(issue.deliveries.sent, 3);
     await expectStatus(call('cancelNewsletterSchedule', { listId: list.id, id: issueId }, sender), 400);
});

test('planned issue: people who joined or left before the hour are counted at the hour', async () => {
     const { sender, list, issueId } = await setup(2, 'Zmiany');
     const db = getDb();
     await call('scheduleNewsletterIssue', { listId: list.id, id: issueId, at: `${YEAR}-01-12T09:00` }, sender);
     const leaver = await db.newsletter_subscribers.findFirstOrThrow({ where: { email: 'p0@example.com' } });
     await call('unsubscribeNewsletterSubscriber', { listId: list.id, id: leaver.id }, sender);
     await call('importNewsletterSubscribers', { listId: list.id, consentText: 'formularz na frostbase.pl', rows: [{ email: 'nowa@example.com' }] }, sender);
     await runNewsletterTick(db, { now: new Date(`${YEAR}-01-12T08:01:00Z`) });
     assert.deepEqual(mailed(), ['nowa@example.com', 'p1@example.com']);
});

test('planned issue: taken back, it never goes out and is a draft again', async () => {
     const { sender, viewer, list, issueId } = await setup(2, 'Cofniete');
     const db = getDb();
     await expectStatus(call('scheduleNewsletterIssue', { listId: list.id, id: issueId, at: `${YEAR}-01-12T09:00` }, viewer), 403);
     await call('scheduleNewsletterIssue', { listId: list.id, id: issueId, at: `${YEAR}-01-12T09:00` }, sender);
     await expectStatus(call('cancelNewsletterSchedule', { listId: list.id, id: issueId }, viewer), 403);
     await call('cancelNewsletterSchedule', { listId: list.id, id: issueId }, sender);

     const row = await db.newsletter_issues.findUniqueOrThrow({ where: { id: issueId } });
     assert.equal(row.status, 'draft');
     assert.equal(row.scheduled_at, null);
     await runNewsletterTick(db, { now: new Date(`${YEAR}-01-12T08:00:00Z`) });
     await runNewsletterTick(db, { now: new Date(`${YEAR}-02-12T08:00:00Z`) });
     assert.equal(calls.length, 0);
     assert.equal(await db.newsletter_deliveries.count(), 0);

     // A draft again: it can be changed, planned for another hour, and a second "take back" has nothing to do
     await expectStatus(call('cancelNewsletterSchedule', { listId: list.id, id: issueId }, sender), 400);
     await call('updateNewsletterIssue', { listId: list.id, id: issueId, data: { subject: 'Styczeń, poprawiony' } }, sender);
     const again = await call<any>('scheduleNewsletterIssue', { listId: list.id, id: issueId, at: `${YEAR}-07-01T09:00` }, sender);
     // 09:00 in Warsaw in July is 07:00 UTC
     assert.equal(again.scheduled_at, `${YEAR}-07-01T07:00:00.000Z`);
});

test('planned issue: the server refuses the past, an hour that does not exist and a draft that cannot be sent', async () => {
     const { owner, sender, list, issueId } = await setup(1, 'Odmowy');
     const db = getDb();
     const schedule = (at: unknown, id = issueId) => call('scheduleNewsletterIssue', { listId: list.id, id, at }, sender);
     await expectStatus(schedule('2020-01-12T09:00'), 400);
     await expectStatus(schedule(`${YEAR - 1}-01-01T00:00`), 400);
     // Today's date with an hour that has passed in Poland: built from the clock, in Polish time
     const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(Date.now() - 2 * 60_000)).map((p) => [p.type, p.value]));
     await expectStatus(schedule(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`), 400);
     for (const bad of ['', 'jutro', `${YEAR}-01-12`, `${YEAR}-02-30T09:00`, `${YEAR}-01-12T08:00:00.000Z`, null, 123]) await expectStatus(schedule(bad), 400);
     // The last Sunday of March has no 02:30
     const march = new Date(Date.UTC(YEAR, 2, 31));
     march.setUTCDate(31 - march.getUTCDay());
     await expectStatus(schedule(`${march.toISOString().slice(0, 10)}T02:30`), 400);
     assert.equal((await db.newsletter_issues.findUniqueOrThrow({ where: { id: issueId } })).status, 'draft');

     const empty = await call<any>('createNewsletterIssue', { listId: list.id, subject: 'Pusty' }, sender);
     await expectStatus(schedule(`${YEAR}-01-12T09:00`, empty.id), 400);
     await call('updateNewsletterList', { id: list.id, data: { from_email: null } }, owner);
     await expectStatus(schedule(`${YEAR}-01-12T09:00`), 400);
});

/**
 * CRM contacts of a campaign of the space, one per case of the definition of done.
 *
 * @param ws - Space.
 * @param list - Newsletter list of the space.
 * @param sender - Sender of the space.
 * @param owner - Owner (creates the other space).
 * @returns The contacts by name.
 */
async function campaignContacts(ws: { id: string }, list: { id: string }, sender: any, owner: any) {
     const db = getDb();
     const seq = await call<any>('createOutreachSequence', { workspaceId: ws.id, name: 'Zgoda na oferty' }, sender);
     const company = await db.crm_companies.create({ data: { name: 'Klima-Tech' } });
     const consentAt = new Date('2026-11-20T10:00:00Z');
     const mk = (first_name: string, email: string | null, consent_status = 'none') => db.crm_contacts.create({ data: { company_id: company.id, first_name, last_name: 'Kowalska', email, consent_status, consent_at: consent_status === 'none' ? null : consentAt, consent_source: consent_status === 'granted' ? 'odpowiedź na mail' : null } });
     const contacts = {
          agreed: await mk('Zgoda', 'Zgoda@klima.pl', 'granted'),
          none: await mk('Brak', 'brak@klima.pl'),
          asked: await mk('Pytany', 'pytany@klima.pl', 'asked'),
          refused: await mk('Odmowa', 'odmowa@klima.pl', 'granted'),
          blocked: await mk('Blokada', 'blokada@klima.pl', 'granted'),
          blockedDomain: await mk('Domena', 'ktos@spam.pl', 'granted'),
          left: await mk('Wypisana', 'wypisana@klima.pl', 'granted'),
          both: await mk('Oba', 'p0@example.com', 'granted'),
          noMail: await mk('Bezmaila', null, 'granted'),
          elsewhere: await mk('Obca', 'obca@klima.pl', 'granted'),
     };
     await call('enrollOutreachContacts', { sequenceId: seq.id, contacts: Object.values(contacts).filter((c) => c !== contacts.elsewhere).map((c) => ({ contactId: c.id })) }, sender);
     // A refusal recorded after the consent, the way the app records it
     await call('setOutreachContactConsent', { workspaceId: ws.id, contactId: contacts.refused.id, status: 'refused' }, sender);
     await db.outreach_suppressions.create({ data: { workspace_id: ws.id, value: 'blokada@klima.pl', kind: 'email', reason: 'manual' } });
     await db.outreach_suppressions.create({ data: { workspace_id: null, value: 'spam.pl', kind: 'domain', reason: 'manual' } });
     // She was on the list once and left it
     await call('importNewsletterSubscribers', { listId: list.id, consentText: 'formularz na frostbase.pl', rows: [{ email: 'wypisana@klima.pl' }] }, sender);
     const gone = await db.newsletter_subscribers.findFirstOrThrow({ where: { email: 'wypisana@klima.pl' } });
     await call('unsubscribeNewsletterSubscriber', { listId: list.id, id: gone.id }, sender);
     // A contact with consent who is only in a campaign of another space
     const other = await call<any>('createOutreachWorkspace', { name: 'Inna przestrzeń' }, owner);
     const otherSeq = await call<any>('createOutreachSequence', { workspaceId: other.id, name: 'Inna kampania' }, owner);
     await call('enrollOutreachContacts', { sequenceId: otherSeq.id, contacts: [{ contactId: contacts.elsewhere.id }] }, owner);
     return { contacts, consentAt };
}

test('campaign consents: only contacts who agreed get the issue; a person in both groups gets one mail', async () => {
     const { owner, sender, ws, list, issueId } = await setup(2, 'Zgody');
     const db = getDb();
     const { consentAt } = await campaignContacts(ws, list, sender, owner);

     await expectStatus(call('updateNewsletterIssue', { listId: list.id, id: issueId, data: { audience: 'wszyscy' } }, sender), 400);
     await call('updateNewsletterIssue', { listId: list.id, id: issueId, data: { audience: 'both' } }, sender);
     const preview = await call<any>('previewNewsletterIssue', { listId: list.id, id: issueId }, sender);
     // List: p0, p1. Consents: zgoda, p0. Both: p0, p1, zgoda
     assert.deepEqual(preview.audiences, { list: 2, consents: 2, both: 3 });
     assert.equal(preview.recipients, 3);
     // Looking at the numbers adds nobody to the list
     assert.equal(await db.newsletter_subscribers.count({ where: { list_id: list.id } }), 3);

     const res = await call<any>('scheduleNewsletterIssue', { listId: list.id, id: issueId, at: `${YEAR}-01-12T09:00` }, sender);
     assert.equal(res.recipients, 3);
     assert.equal(await db.newsletter_subscribers.count({ where: { list_id: list.id } }), 3);
     await runNewsletterTick(db, { now: new Date(`${YEAR}-01-12T08:00:30Z`) });

     assert.deepEqual(mailed(), ['p0@example.com', 'p1@example.com', 'zgoda@klima.pl']);
     assert.equal(await db.newsletter_deliveries.count(), 3);

     // The contact is on the list now, with where the consent came from and when it was given
     const added = await db.newsletter_subscribers.findFirstOrThrow({ where: { list_id: list.id, email: 'zgoda@klima.pl' } });
     assert.equal(added.status, 'subscribed');
     assert.equal(added.source, 'campaign_consent');
     assert.equal(added.name, 'Zgoda Kowalska');
     assert.equal(added.consent_at?.toISOString(), consentAt.toISOString());
     assert.match(added.consent_text!, /Zgoda z kampanii/);
     assert.match(added.consent_text!, /odpowiedź na mail/);
     // Her mail carries her own unsubscribe link, and it works like for anyone on the list
     const mail = calls.flatMap((c) => (Array.isArray(c.body) ? c.body : [])).find((e: any) => e.to[0] === 'zgoda@klima.pl');
     assert.ok(mail.headers['List-Unsubscribe'].includes('/n/u/'));

     // Nobody else was added, and the person who left stays out
     assert.equal(await db.newsletter_subscribers.count({ where: { list_id: list.id } }), 4);
     assert.equal((await db.newsletter_subscribers.findFirstOrThrow({ where: { email: 'wypisana@klima.pl' } })).status, 'unsubscribed');
     assert.equal((await db.newsletter_subscribers.findFirstOrThrow({ where: { email: 'p0@example.com' } })).source, 'import');
});

test('campaign consents alone: the list does not get the issue, and sending now follows the same rules', async () => {
     const { owner, sender, ws, list, issueId } = await setup(2, 'Same zgody');
     const db = getDb();
     await campaignContacts(ws, list, sender, owner);
     await call('updateNewsletterIssue', { listId: list.id, id: issueId, data: { audience: 'consents' } }, sender);
     assert.equal((await call<any>('getNewsletterIssue', { listId: list.id, id: issueId }, sender)).audience, 'consents');
     assert.equal((await call<any>('previewNewsletterIssue', { listId: list.id, id: issueId }, sender)).recipients, 2);

     const res = await call<any>('sendNewsletterIssue', { listId: list.id, id: issueId }, sender);
     assert.equal(res.queued, 2);
     assert.deepEqual(mailed(), ['p0@example.com', 'zgoda@klima.pl']);
     assert.equal(await db.newsletter_deliveries.count(), 2);
});

test('campaign consents: a consent taken back or an address blocked before the hour gets nothing', async () => {
     const { owner, sender, ws, list, issueId } = await setup(0, 'Zmiana zdania');
     const db = getDb();
     const { contacts } = await campaignContacts(ws, list, sender, owner);
     await call('updateNewsletterIssue', { listId: list.id, id: issueId, data: { audience: 'consents' } }, sender);
     const res = await call<any>('scheduleNewsletterIssue', { listId: list.id, id: issueId, at: `${YEAR}-01-12T09:00` }, sender);
     assert.equal(res.recipients, 2);
     await call('setOutreachContactConsent', { workspaceId: ws.id, contactId: contacts.agreed.id, status: 'refused' }, sender);
     await db.outreach_suppressions.create({ data: { workspace_id: ws.id, value: 'p0@example.com', kind: 'email', reason: 'manual' } });

     await runNewsletterTick(db, { now: new Date(`${YEAR}-01-12T08:00:00Z`) });
     assert.equal(calls.length, 0);
     assert.equal(await db.newsletter_deliveries.count(), 0);
     const issue = await db.newsletter_issues.findUniqueOrThrow({ where: { id: issueId } });
     assert.equal(issue.status, 'failed');
     assert.match(issue.last_error!, /Brak/);
     assert.equal(await db.newsletter_subscribers.count({ where: { list_id: list.id, status: 'subscribed' } }), 0);
});

test('campaign consents: a contact added to the list gets nothing once the consent is gone, and is back when it returns', async () => {
     const { owner, sender, ws, list, issueId } = await setup(1, 'Zgoda znika');
     const db = getDb();
     const { contacts } = await campaignContacts(ws, list, sender, owner);
     await call('updateNewsletterIssue', { listId: list.id, id: issueId, data: { audience: 'consents' } }, sender);
     await call('sendNewsletterIssue', { listId: list.id, id: issueId }, sender);
     assert.deepEqual(mailed(), ['p0@example.com', 'zgoda@klima.pl']);

     // The consent goes back to "none" (no refusal, so nothing lands on the suppression list)
     await call('setOutreachContactConsent', { workspaceId: ws.id, contactId: contacts.agreed.id, status: 'none' }, sender);
     /** Sends a new issue to an audience. @returns Addresses it went to. */
     const sendTo = async (audience: string): Promise<string[]> => {
          calls = [];
          const { id } = await call<any>('createNewsletterIssue', { listId: list.id, subject: `Do: ${audience}` }, sender);
          await call('updateNewsletterIssue', { listId: list.id, id, data: { body: 'Treść', audience } }, sender);
          const { recipients } = await call<any>('previewNewsletterIssue', { listId: list.id, id }, sender);
          await call('sendNewsletterIssue', { listId: list.id, id }, sender);
          // The number shown before sending is the number of mails that go out
          assert.equal(recipients, mailed().length);
          return mailed();
     };
     // p0 signed up to the list herself, so she stays; the contact whose only ground was the consent does not
     assert.deepEqual(await sendTo('list'), ['p0@example.com']);
     assert.deepEqual(await sendTo('both'), ['p0@example.com']);
     assert.deepEqual(await sendTo('consents'), ['p0@example.com']);
     assert.equal(await db.newsletter_deliveries.count({ where: { email: 'zgoda@klima.pl' } }), 1);

     // "Asked" is not a consent either
     await call('setOutreachContactConsent', { workspaceId: ws.id, contactId: contacts.agreed.id, status: 'asked' }, sender);
     assert.deepEqual(await sendTo('list'), ['p0@example.com']);

     // The consent is given again: the same row gets mail again
     await call('setOutreachContactConsent', { workspaceId: ws.id, contactId: contacts.agreed.id, status: 'granted' }, sender);
     assert.deepEqual(await sendTo('list'), ['p0@example.com', 'zgoda@klima.pl']);
     assert.equal(await db.newsletter_subscribers.count({ where: { list_id: list.id, email: 'zgoda@klima.pl' } }), 1);
});

test('campaign consents: a contact removed from the list by hand does not come back with the next issue', async () => {
     const { owner, sender, ws, list, issueId } = await setup(1, 'Usunięty');
     const db = getDb();
     await campaignContacts(ws, list, sender, owner);
     await call('updateNewsletterIssue', { listId: list.id, id: issueId, data: { audience: 'consents' } }, sender);
     await call('sendNewsletterIssue', { listId: list.id, id: issueId }, sender);
     const row = await db.newsletter_subscribers.findFirstOrThrow({ where: { list_id: list.id, email: 'zgoda@klima.pl' } });
     await call('deleteNewsletterSubscriber', { listId: list.id, id: row.id }, owner);
     // The row stays as "unsubscribed", so the next issue cannot add the contact again
     assert.equal((await db.newsletter_subscribers.findUniqueOrThrow({ where: { id: row.id } })).status, 'unsubscribed');
     // A subscriber from a form or an import is still deleted
     await call('importNewsletterSubscribers', { listId: list.id, consentText: 'formularz na frostbase.pl', rows: [{ email: 'inna@example.com' }] }, sender);
     const imported = await db.newsletter_subscribers.findFirstOrThrow({ where: { list_id: list.id, email: 'inna@example.com' } });
     await call('deleteNewsletterSubscriber', { listId: list.id, id: imported.id }, owner);
     assert.equal(await db.newsletter_subscribers.count({ where: { id: imported.id } }), 0);

     calls = [];
     const { id } = await call<any>('createNewsletterIssue', { listId: list.id, subject: 'Kolejne' }, sender);
     await call('updateNewsletterIssue', { listId: list.id, id, data: { body: 'Treść', audience: 'both' } }, sender);
     await call('sendNewsletterIssue', { listId: list.id, id }, sender);
     assert.deepEqual(mailed(), ['p0@example.com']);
});

test('planned issue: one issue that cannot start does not stop the others', async () => {
     const { sender, list, issueId } = await setup(2, 'Dwa wydania');
     const db = getDb();
     const second = await call<any>('createNewsletterIssue', { listId: list.id, subject: 'Drugie' }, sender);
     await call('updateNewsletterIssue', { listId: list.id, id: second.id, data: { body: 'Treść' } }, sender);
     await call('scheduleNewsletterIssue', { listId: list.id, id: issueId, at: `${YEAR}-01-12T09:00` }, sender);
     await call('scheduleNewsletterIssue', { listId: list.id, id: second.id, at: `${YEAR}-01-12T09:05` }, sender);
     // The first issue breaks when it is queued: its audience is one the code does not expect to fail on
     await db.$executeRawUnsafe(`CREATE FUNCTION ng116_fail() RETURNS trigger AS $$ BEGIN IF NEW.issue_id = '${issueId}' THEN RAISE EXCEPTION 'boom'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
     await db.$executeRawUnsafe('CREATE TRIGGER ng116_fail BEFORE INSERT ON newsletter_deliveries FOR EACH ROW EXECUTE FUNCTION ng116_fail()');
     try {
          const tick = await runNewsletterTick(db, { now: new Date(`${YEAR}-01-12T08:06:00Z`) });
          assert.deepEqual(tick.started, [second.id]);
          assert.equal(mailed().length, 2);
          // The broken one is still planned and is tried again by the next tick
          assert.equal((await db.newsletter_issues.findUniqueOrThrow({ where: { id: issueId } })).status, 'scheduled');
     } finally {
          await db.$executeRawUnsafe('DROP TRIGGER ng116_fail ON newsletter_deliveries');
          await db.$executeRawUnsafe('DROP FUNCTION ng116_fail()');
     }
     await runNewsletterTick(db, { now: new Date(`${YEAR}-01-12T08:07:00Z`) });
     assert.equal(mailed().length, 4);
});
