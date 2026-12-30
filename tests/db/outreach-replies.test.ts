/**
 * Replies inbox of a mailing space (NG-113): the list "to handle" and "all",
 * one conversation with the full text, and the three outcomes. Consent stores
 * status, date and source and adds the contact to an offer campaign exactly
 * once; refusal blocks the address and stops its campaigns in the space; a
 * question only takes the conversation off the list.
 *
 * @module tests/db/outreach-replies
 */

import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { useTestDatabase, call, createUser, expectStatus, getDb } from './harness';
import { setMailboxDriverFactory, type IncomingEmail } from '../../src/server/outreach/drivers';
import { runOutreachTick } from '../../src/server/outreach/scheduler';
import { syncInboxes } from '../../src/server/outreach/inbox';

useTestDatabase();
process.env.NEXTAUTH_SECRET ??= 'test-secret-for-outreach';
afterEach(() => setMailboxDriverFactory(null));

const MON_10 = new Date('2026-12-07T09:00:00Z');
const REPLY_AT = new Date('2026-12-07T09:08:00Z');

/**
 * @param over - Fields to override.
 * @returns Incoming message.
 */
function incoming(over: Partial<IncomingEmail>): IncomingEmail {
     return { providerMessageId: `in-${Math.random()}`, threadId: null, fromEmail: 'anna@sala.pl', subject: 'Re: Pytanie', snippet: 'Tak, prosimy o ofertę', rfcMessageId: null, inReplyTo: null, autoSubmitted: null, precedence: null, xAutoResponseSuppress: null, contentType: 'text/plain', receivedAt: REPLY_AT, ...over };
}

/** Mail waiting in each fake mailbox, by mailbox id. */
const INBOXES = new Map<string, IncomingEmail[]>();
let sentCount = 0;

/**
 * Fake mailboxes: sends get Gmail-like thread ids, every mailbox reads its own queue.
 */
function useFakeMailboxes(): void {
     setMailboxDriverFactory(async (_db, mailbox) => ({
          async send(mail) {
               sentCount += 1;
               return { providerMessageId: `p${sentCount}`, threadId: mail.threadId ?? `1a2b3c${sentCount}`, rfcMessageId: `<m${sentCount}@test>` };
          },
          async fetchNew(cursor) {
               return { messages: cursor === null ? [] : (INBOXES.get(mailbox.id) ?? []).splice(0), cursor: String(Number(cursor ?? 0) + 1) };
          },
          async listSendAs() {
               return [];
          },
          async verify() {
               return { email: mailbox.email };
          },
     }));
}

/**
 * A space with one consent campaign sent to three contacts, and a fake mailbox
 * whose inbox the test fills.
 *
 * @param spaceName - Name of the space.
 * @param owner - Owner who creates it; a new one when left out.
 * @returns Everything a test needs to make replies arrive.
 */
async function sentCampaign(spaceName = 'FrostBase', owner?: Awaited<ReturnType<typeof createUser>>) {
     const db = getDb();
     useFakeMailboxes();
     const user = owner ?? (await createUser({ role: 'OWNER' }));
     const ws = await call<any>('createOutreachWorkspace', { name: spaceName }, user);
     const mb = await db.outreach_mailboxes.create({ data: { workspace_id: ws.id, provider: 'gmail', email: `kontakt@${spaceName.toLowerCase()}.pl`, credentials: 'v1:a:b:c', daily_limit: 30 } });
     const { id: seqId } = await call<any>('createOutreachSequence', { workspaceId: ws.id, name: 'Zgoda HVAC' }, user);
     await call('saveOutreachSteps', { sequenceId: seqId, steps: [{ subject: 'Pytanie', body: 'Czy możemy przesłać ofertę?' }, { subject: 'x', body: 'Przypomnienie', delay_days: 5, mode: 'reply' }] }, user);
     await call('updateOutreachSequence', { id: seqId, data: { mailbox_ids: [mb.id], min_gap_seconds: 30, max_gap_seconds: 30 } }, user);
     const inbox: IncomingEmail[] = [];
     INBOXES.set(mb.id, inbox);
     const suffix = spaceName.toLowerCase();
     const company = await db.crm_companies.create({ data: { name: `Sala ${spaceName}`, industry: 'Montaż klimatyzacji' } });
     const contacts = [];
     for (const name of ['anna', 'ola', 'ewa']) contacts.push(await db.crm_contacts.create({ data: { company_id: company.id, first_name: name, last_name: 'X', email: `${name}@${suffix === 'frostbase' ? 'sala' : suffix}.pl` } }));
     await call('enrollOutreachContacts', { sequenceId: seqId, contacts: contacts.map((c) => ({ contactId: c.id })) }, user);
     await call('setOutreachSequenceStatus', { id: seqId, status: 'active' }, user);
     for (let i = 0; i < 3; i++) await runOutreachTick(db, new Date(MON_10.getTime() + i * 60_000));
     const sent = await db.outreach_messages.findMany({ where: { direction: 'out', outreach_enrollments: { sequence_id: seqId } }, include: { outreach_enrollments: { include: { crm_contacts: true } } } });
     assert.equal(sent.length, 3);
     const byName = new Map(sent.map((m) => [m.outreach_enrollments.crm_contacts.first_name, m]));
     /** Reads the inbox once, after the sync interval. */
     const sync = (minutes = 10) => syncInboxes(db, new Date(MON_10.getTime() + minutes * 60_000));
     return { db, owner: user, ws, mb, seqId, contacts, inbox, byName, sync };
}

/**
 * @param s - Result of {@link sentCampaign}.
 * @param kind - Kind of the new campaign.
 * @param status - Status it should end in.
 * @param name - Its name.
 * @returns Id of the campaign.
 */
async function campaign(s: Awaited<ReturnType<typeof sentCampaign>>, kind: 'offer' | 'consent_request', status: 'draft' | 'active', name = 'Oferta po zgodzie'): Promise<string> {
     const { id } = await call<any>('createOutreachSequence', { workspaceId: s.ws.id, name, kind }, s.owner);
     await call('saveOutreachSteps', { sequenceId: id, steps: [{ subject: 'Oferta', body: 'Oto oferta' }] }, s.owner);
     await call('updateOutreachSequence', { id, data: { mailbox_ids: [s.mb.id] } }, s.owner);
     if (status === 'active') await call('setOutreachSequenceStatus', { id, status: 'active' }, s.owner);
     return id;
}

test('replies: only real replies wait to be handled; the conversation carries the full text as text', async () => {
     const s = await sentCampaign();
     const long = `Dzień dobry, <b>tak</b>, proszę przesłać. ${'Interesuje nas ewidencja czynnika. '.repeat(40)}<script>alert(1)</script>`;
     assert.ok(long.length > 500);
     s.inbox.push(
          incoming({ threadId: s.byName.get('anna')!.thread_id, fromEmail: 'anna@sala.pl', snippet: long.slice(0, 120), text: long }),
          incoming({ inReplyTo: s.byName.get('ola')!.rfc_message_id, fromEmail: 'ola@sala.pl', subject: 'Odpowiedź automatyczna: Pytanie', autoSubmitted: 'auto-replied', snippet: 'Jestem na urlopie' }),
          incoming({ fromEmail: 'mailer-daemon@googlemail.com', subject: 'Delivery Status Notification (Failure)', snippet: "Address not found. Your message wasn't delivered to ewa@sala.pl" }),
     );
     assert.deepEqual(await s.sync(), { replies: 1, bounces: 1, autoReplies: 1 });

     const open = await call<any>('getOutreachReplies', { workspaceId: s.ws.id, filter: 'open' }, s.owner);
     assert.deepEqual(open.counts, { open: 1, all: 1 });
     assert.deepEqual(open.items.map((i: any) => i.email), ['anna@sala.pl']);
     assert.equal(open.items[0].company, 'Sala FrostBase');
     assert.equal(open.items[0].handled_at, null);
     const all = await call<any>('getOutreachReplies', { workspaceId: s.ws.id, filter: 'all' }, s.owner);
     assert.deepEqual(all.items.map((i: any) => i.email), ['anna@sala.pl']);

     const [space] = await call<any[]>('getOutreachWorkspaces', undefined, s.owner);
     assert.equal(space.reply_count, 1);

     const thread = await call<any>('getOutreachReply', open.items[0].id, s.owner);
     assert.deepEqual(thread.messages.map((m: any) => m.direction), ['out', 'in']);
     assert.equal(thread.messages[0].step, 1);
     assert.match(thread.messages[0].body, /Czy możemy przesłać ofertę\?/);
     // The reply is stored whole and handed over untouched: the screen shows it as text
     assert.equal(thread.messages[1].body, long);
     assert.equal(thread.gmail_url, `https://mail.google.com/mail/?authuser=${encodeURIComponent('kontakt@frostbase.pl')}#all/${s.byName.get('anna')!.thread_id}`);
     assert.equal(thread.about, 'Montaż klimatyzacji');
     assert.deepEqual(thread.offers, []);

     // The notification leads to this conversation
     const note = await s.db.notifications.findFirstOrThrow({ where: { user_id: s.owner.id, type: 'outreach_reply' } });
     assert.equal(note.link, `/outreach/${s.ws.id}?tab=replies&reply=${open.items[0].id}`);
});

test('replies: consent stores status, date and source and adds the contact to the offer once, also on a double click', async () => {
     const s = await sentCampaign();
     const offerId = await campaign(s, 'offer', 'draft');
     s.inbox.push(incoming({ threadId: s.byName.get('anna')!.thread_id, text: 'Tak, można wysłać.' }));
     await s.sync();
     const [item] = (await call<any>('getOutreachReplies', { workspaceId: s.ws.id, filter: 'open' }, s.owner)).items;
     const thread = await call<any>('getOutreachReply', item.id, s.owner);
     assert.deepEqual(thread.offers, [{ id: offerId, name: 'Oferta po zgodzie', status: 'draft' }]);

     // Two clicks at once: both answer, one enrollment
     const results = await Promise.all([1, 2].map(() => call<any>('handleOutreachReply', { id: item.id, outcome: 'consent', sequenceId: offerId }, s.owner)));
     assert.deepEqual(results.map((r) => r.outcome), ['consent', 'consent']);
     assert.equal(results.filter((r) => r.already).length, 1);
     assert.equal(await s.db.outreach_enrollments.count({ where: { sequence_id: offerId, contact_id: s.contacts[0].id } }), 1);

     const contact = await s.db.crm_contacts.findUniqueOrThrow({ where: { id: s.contacts[0].id } });
     assert.equal(contact.consent_status, 'granted');
     // The consent was given when the reply came, not when somebody clicked
     assert.equal(contact.consent_at?.toISOString(), REPLY_AT.toISOString());
     assert.match(contact.consent_source!, /Odpowiedź na kampanię „Zgoda HVAC”/);

     const reply = await s.db.outreach_messages.findFirstOrThrow({ where: { direction: 'in', kind: 'reply' } });
     assert.equal(reply.outcome, 'consent');
     assert.ok(reply.handled_at);
     const after = await call<any>('getOutreachReplies', { workspaceId: s.ws.id, filter: 'open' }, s.owner);
     assert.deepEqual(after.counts, { open: 0, all: 1 });
     const all = await call<any>('getOutreachReplies', { workspaceId: s.ws.id, filter: 'all' }, s.owner);
     assert.equal(all.items[0].outcome, 'consent');
     assert.equal((await call<any[]>('getOutreachWorkspaces', undefined, s.owner))[0].reply_count, 0);

     // A third click later changes nothing
     const again = await call<any>('handleOutreachReply', { id: item.id, outcome: 'refusal' }, s.owner);
     assert.equal(again.already, true);
     assert.equal(again.outcome, 'consent');
     assert.equal((await s.db.crm_contacts.findUniqueOrThrow({ where: { id: s.contacts[0].id } })).consent_status, 'granted');
     assert.equal(await s.db.outreach_suppressions.count(), 0);
     const audit = await s.db.outreach_audit_log.findMany({ where: { workspace_id: s.ws.id, action: 'reply.handled' } });
     assert.equal(audit.length, 1);
});

test('replies: a running offer campaign needs a confirmation, a draft does not; without an offer campaign consent is refused', async () => {
     const s = await sentCampaign();
     s.inbox.push(incoming({ threadId: s.byName.get('anna')!.thread_id }), incoming({ threadId: s.byName.get('ola')!.thread_id, fromEmail: 'ola@sala.pl' }));
     await s.sync();
     const { items } = await call<any>('getOutreachReplies', { workspaceId: s.ws.id, filter: 'open' }, s.owner);
     const anna = items.find((i: any) => i.email === 'anna@sala.pl');
     const ola = items.find((i: any) => i.email === 'ola@sala.pl');

     // No offer campaign yet: nothing to add to, and the consent campaign itself is not a target
     await expectStatus(call('handleOutreachReply', { id: anna.id, outcome: 'consent' }, s.owner), 400);
     await expectStatus(call('handleOutreachReply', { id: anna.id, outcome: 'consent', sequenceId: s.seqId }, s.owner), 400);
     assert.equal((await s.db.crm_contacts.findUniqueOrThrow({ where: { id: s.contacts[0].id } })).consent_status, 'none');

     const running = await campaign(s, 'offer', 'active', 'Oferta wysyła');
     await expectStatus(call('handleOutreachReply', { id: anna.id, outcome: 'consent', sequenceId: running }, s.owner), 409);
     assert.equal(await s.db.outreach_enrollments.count({ where: { sequence_id: running } }), 0);
     assert.equal((await s.db.crm_contacts.findUniqueOrThrow({ where: { id: s.contacts[0].id } })).consent_status, 'none');
     const confirmed = await call<any>('handleOutreachReply', { id: anna.id, outcome: 'consent', sequenceId: running, confirmed: true }, s.owner);
     assert.equal(confirmed.already, false);
     assert.equal(await s.db.outreach_enrollments.count({ where: { sequence_id: running, contact_id: s.contacts[0].id } }), 1);

     const draft = await campaign(s, 'offer', 'draft', 'Oferta szkic');
     await call('handleOutreachReply', { id: ola.id, outcome: 'consent', sequenceId: draft }, s.owner);
     assert.equal(await s.db.outreach_enrollments.count({ where: { sequence_id: draft, contact_id: s.contacts[1].id } }), 1);

     // An offer campaign of another space is not a target
     const other = await sentCampaign('Inna', s.owner);
     const foreign = await campaign(other, 'offer', 'draft');
     other.inbox.push(incoming({ threadId: other.byName.get('anna')!.thread_id, fromEmail: 'anna@inna.pl' }));
     await other.sync();
     const [theirs] = (await call<any>('getOutreachReplies', { workspaceId: other.ws.id, filter: 'open' }, s.owner)).items;
     await expectStatus(call('handleOutreachReply', { id: theirs.id, outcome: 'consent', sequenceId: draft }, s.owner), 400);
     await call('handleOutreachReply', { id: theirs.id, outcome: 'consent', sequenceId: foreign }, s.owner);
});

test('replies: refusal blocks the address and stops its campaigns in this space only', async () => {
     const s = await sentCampaign();
     const second = await campaign(s, 'consent_request', 'active', 'Druga kampania');
     await call('enrollOutreachContacts', { sequenceId: second, contacts: [{ contactId: s.contacts[0].id }] }, s.owner);
     // The same contact also goes through a campaign of another space
     const other = await sentCampaign('Inna', s.owner);
     const elsewhere = await campaign(other, 'consent_request', 'active', 'Obca kampania');
     await call('enrollOutreachContacts', { sequenceId: elsewhere, contacts: [{ contactId: s.contacts[0].id }] }, s.owner);

     s.inbox.push(incoming({ threadId: s.byName.get('anna')!.thread_id, text: 'Proszę więcej nie pisać.' }));
     await s.sync();
     const [item] = (await call<any>('getOutreachReplies', { workspaceId: s.ws.id, filter: 'open' }, s.owner)).items;
     const result = await call<any>('handleOutreachReply', { id: item.id, outcome: 'refusal' }, s.owner);
     assert.equal(result.outcome, 'refusal');

     const contact = await s.db.crm_contacts.findUniqueOrThrow({ where: { id: s.contacts[0].id } });
     assert.equal(contact.consent_status, 'refused');
     assert.equal(contact.consent_at?.toISOString(), REPLY_AT.toISOString());
     assert.equal(await s.db.outreach_suppressions.count({ where: { workspace_id: s.ws.id, value: 'anna@sala.pl', reason: 'refused' } }), 1);
     assert.equal(await s.db.outreach_suppressions.count({ where: { workspace_id: other.ws.id } }), 0);
     const status = async (sequenceId: string) => (await s.db.outreach_enrollments.findFirstOrThrow({ where: { sequence_id: sequenceId, contact_id: s.contacts[0].id } })).status;
     assert.equal(await status(second), 'unsubscribed');
     assert.equal(await status(elsewhere), 'active');
     assert.equal((await s.db.outreach_messages.findFirstOrThrow({ where: { direction: 'in', kind: 'reply' } })).outcome, 'refusal');
     assert.deepEqual((await call<any>('getOutreachReplies', { workspaceId: s.ws.id, filter: 'open' }, s.owner)).counts, { open: 0, all: 1 });
});

test('replies: a question only marks the conversation as handled; a later reply opens it again', async () => {
     const s = await sentCampaign();
     await campaign(s, 'offer', 'draft');
     s.inbox.push(incoming({ threadId: s.byName.get('anna')!.thread_id, text: 'A ile to kosztuje?' }));
     await s.sync();
     const [item] = (await call<any>('getOutreachReplies', { workspaceId: s.ws.id, filter: 'open' }, s.owner)).items;
     const enrollmentsBefore = await s.db.outreach_enrollments.count();
     const result = await call<any>('handleOutreachReply', { id: item.id, outcome: 'question' }, s.owner);
     assert.equal(result.outcome, 'question');

     const contact = await s.db.crm_contacts.findUniqueOrThrow({ where: { id: s.contacts[0].id } });
     assert.equal(contact.consent_status, 'none');
     assert.equal(contact.consent_at, null);
     assert.equal(await s.db.outreach_suppressions.count(), 0);
     assert.equal(await s.db.outreach_enrollments.count(), enrollmentsBefore);
     assert.equal((await s.db.outreach_enrollments.findFirstOrThrow({ where: { sequence_id: s.seqId, contact_id: s.contacts[0].id } })).status, 'replied');
     const reply = await s.db.outreach_messages.findFirstOrThrow({ where: { direction: 'in', kind: 'reply' } });
     assert.equal(reply.outcome, 'question');
     assert.ok(reply.handled_at);
     assert.deepEqual((await call<any>('getOutreachReplies', { workspaceId: s.ws.id, filter: 'open' }, s.owner)).counts, { open: 0, all: 1 });

     // The company writes again in the same thread
     s.inbox.push(incoming({ threadId: s.byName.get('anna')!.thread_id, text: 'To jednak proszę o ofertę.', receivedAt: new Date(REPLY_AT.getTime() + 3600_000) }));
     await s.sync(20);
     const reopened = await call<any>('getOutreachReplies', { workspaceId: s.ws.id, filter: 'open' }, s.owner);
     assert.deepEqual(reopened.counts, { open: 1, all: 1 });
     assert.equal(reopened.items[0].snippet, 'To jednak proszę o ofertę.');
     const thread = await call<any>('getOutreachReply', item.id, s.owner);
     assert.deepEqual(thread.messages.map((m: any) => m.direction), ['out', 'in', 'in']);
});

test('replies: a consent or refusal noted by hand at the contact settles its waiting reply', async () => {
     const s = await sentCampaign();
     s.inbox.push(incoming({ threadId: s.byName.get('anna')!.thread_id }), incoming({ threadId: s.byName.get('ola')!.thread_id, fromEmail: 'ola@sala.pl' }), incoming({ threadId: s.byName.get('ewa')!.thread_id, fromEmail: 'ewa@sala.pl' }));
     await s.sync();
     await call('setOutreachContactConsent', { workspaceId: s.ws.id, contactId: s.contacts[0].id, status: 'granted', source: 'telefon' }, s.owner);
     await call('setOutreachContactConsent', { workspaceId: s.ws.id, contactId: s.contacts[1].id, status: 'refused' }, s.owner);
     // "Asked" is no answer: the reply keeps waiting
     await call('setOutreachContactConsent', { workspaceId: s.ws.id, contactId: s.contacts[2].id, status: 'asked' }, s.owner);

     const open = await call<any>('getOutreachReplies', { workspaceId: s.ws.id, filter: 'open' }, s.owner);
     assert.deepEqual(open.items.map((i: any) => i.email), ['ewa@sala.pl']);
     const all = await call<any>('getOutreachReplies', { workspaceId: s.ws.id, filter: 'all' }, s.owner);
     assert.deepEqual(Object.fromEntries(all.items.map((i: any) => [i.email, i.outcome])), { 'anna@sala.pl': 'consent', 'ola@sala.pl': 'refusal', 'ewa@sala.pl': null });
});

test('replies: an address put on the block list no longer waits for a decision', async () => {
     const s = await sentCampaign();
     s.inbox.push(incoming({ threadId: s.byName.get('anna')!.thread_id }), incoming({ threadId: s.byName.get('ola')!.thread_id, fromEmail: 'ola@sala.pl' }));
     await s.sync();
     await call('addOutreachSuppressions', { workspaceId: s.ws.id, values: ['Anna@sala.pl'] }, s.owner);

     const open = await call<any>('getOutreachReplies', { workspaceId: s.ws.id, filter: 'open' }, s.owner);
     assert.deepEqual(open.items.map((i: any) => i.email), ['ola@sala.pl']);
     const all = await call<any>('getOutreachReplies', { workspaceId: s.ws.id, filter: 'all' }, s.owner);
     assert.equal(all.items.find((i: any) => i.email === 'anna@sala.pl').outcome, 'refusal');
});

test('replies: the migration settles only replies older than a stored consent, refusal or block', async () => {
     const s = await sentCampaign();
     const db = getDb();
     s.inbox.push(
          incoming({ threadId: s.byName.get('anna')!.thread_id, receivedAt: new Date('2026-12-01T10:00:00Z') }),
          incoming({ threadId: s.byName.get('anna')!.thread_id, receivedAt: new Date('2026-12-20T10:00:00Z') }),
          incoming({ threadId: s.byName.get('ola')!.thread_id, fromEmail: 'ola@sala.pl', receivedAt: new Date('2026-12-01T10:00:00Z') }),
          incoming({ threadId: s.byName.get('ewa')!.thread_id, fromEmail: 'ewa@sala.pl', receivedAt: new Date('2026-12-01T10:00:00Z') }),
     );
     await s.sync();
     // The state before the inbox existed: decisions stored at the contact or on the block list, no reply marked
     await db.crm_contacts.update({ where: { id: s.contacts[0].id }, data: { consent_status: 'granted', consent_at: new Date('2026-12-10T00:00:00Z') } });
     await db.outreach_suppressions.create({ data: { workspace_id: s.ws.id, value: 'ola@sala.pl', kind: 'email', reason: 'unsubscribed', created_at: new Date('2026-12-05T00:00:00Z') } });
     const already = new Date('2026-12-02T00:00:00Z');
     const ewa = await db.outreach_messages.findFirstOrThrow({ where: { direction: 'in', outreach_enrollments: { contact_id: s.contacts[2].id } } });
     await db.outreach_messages.update({ where: { id: ewa.id }, data: { handled_at: already, outcome: 'question' } });
     await db.crm_contacts.update({ where: { id: s.contacts[2].id }, data: { consent_status: 'refused', consent_at: new Date('2026-12-10T00:00:00Z') } });

     const sql = readFileSync(new URL('../../prisma/migrations/0023_outreach_reply_inbox/migration.sql', import.meta.url), 'utf8');
     const updates = sql.split(';').map((part) => part.replace(/^\s*--.*$/gm, '').trim()).filter((part) => part.startsWith('UPDATE'));
     assert.equal(updates.length, 2);
     for (const statement of updates) await db.$executeRawUnsafe(statement);

     const rows = await db.outreach_messages.findMany({ where: { direction: 'in', kind: 'reply' }, orderBy: { created_at: 'asc' }, include: { outreach_enrollments: { select: { crm_contacts: { select: { email: true } } } } } });
     const seen = rows.map((r) => [r.outreach_enrollments.crm_contacts.email, r.created_at.toISOString().slice(0, 10), r.outcome, r.handled_at?.toISOString().slice(0, 10) ?? null]);
     assert.deepEqual(seen.sort(), [
          ['anna@sala.pl', '2026-12-01', 'consent', '2026-12-10'],
          // Came after the consent was stored: still waits
          ['anna@sala.pl', '2026-12-20', null, null],
          // Handled before: the migration leaves it as it was
          ['ewa@sala.pl', '2026-12-01', 'question', '2026-12-02'],
          ['ola@sala.pl', '2026-12-01', 'refusal', '2026-12-05'],
     ]);
});

test('replies: nobody without a role in the space reads or handles them; a viewer reads only', async () => {
     const s = await sentCampaign();
     s.inbox.push(incoming({ threadId: s.byName.get('anna')!.thread_id }));
     await s.sync();
     const [item] = (await call<any>('getOutreachReplies', { workspaceId: s.ws.id, filter: 'open' }, s.owner)).items;

     const outsider = await createUser({ role: 'PROJECT_MANAGER' });
     await expectStatus(call('getOutreachReplies', { workspaceId: s.ws.id, filter: 'all' }, outsider), 404);
     await expectStatus(call('getOutreachReply', item.id, outsider), 404);
     await expectStatus(call('handleOutreachReply', { id: item.id, outcome: 'question' }, outsider), 404);
     await expectStatus(call('getOutreachReply', item.id, null), 401);

     // A member of another space is an outsider here
     const other = await call<any>('createOutreachWorkspace', { name: 'Obca' }, s.owner);
     const neighbour = await createUser();
     await call('addOutreachMember', { workspaceId: other.id, email: neighbour.email, role: 'admin' }, s.owner);
     await expectStatus(call('getOutreachReplies', { workspaceId: s.ws.id, filter: 'all' }, neighbour), 404);
     await expectStatus(call('getOutreachReply', item.id, neighbour), 404);
     assert.equal((await call<any[]>('getOutreachWorkspaces', undefined, neighbour))[0].reply_count, 0);

     const viewer = await createUser();
     await call('addOutreachMember', { workspaceId: s.ws.id, email: viewer.email, role: 'viewer' }, s.owner);
     assert.equal((await call<any>('getOutreachReply', item.id, viewer)).email, 'anna@sala.pl');
     await expectStatus(call('handleOutreachReply', { id: item.id, outcome: 'question' }, viewer), 403);
     assert.equal((await s.db.outreach_messages.findFirstOrThrow({ where: { direction: 'in', kind: 'reply' } })).handled_at, null);
});
