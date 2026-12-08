/**
 * Newsletter lists and subscribers (NG-93): list settings and validation,
 * role checks, CSV import with consent record, duplicates, suppressions,
 * unsubscribe and erasure.
 *
 * @module tests/db/newsletter-lists
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, getDb } from './harness';

useTestDatabase();

/**
 * Space with an owner, a sender and a viewer.
 *
 * @returns Fixtures.
 */
async function setup() {
     const owner = await createUser({ role: 'OWNER' });
     const sender = await createUser();
     const viewer = await createUser();
     const ws = await call<any>('createOutreachWorkspace', { name: 'HeyWesele' }, owner);
     await call('addOutreachMember', { workspaceId: ws.id, email: sender.email, role: 'sender' }, owner);
     await call('addOutreachMember', { workspaceId: ws.id, email: viewer.email, role: 'viewer' }, owner);
     return { owner, sender, viewer, ws };
}

test('newsletter: admins manage lists, settings are validated', async () => {
     const { owner, sender, viewer, ws } = await setup();
     await expectStatus(call('createNewsletterList', { workspaceId: ws.id, data: { name: 'Pary' } }, sender), 403);
     const list = await call<any>('createNewsletterList', { workspaceId: ws.id, data: { name: 'Pary', from_email: 'Hej@HeyWesele.pl', allowed_origins: ['https://heywesele.pl/blog', 'http://localhost:3000'] } }, owner);
     assert.match(list.public_key, /^nl_[A-Za-z0-9_-]{24}$/);
     assert.equal(list.from_email, 'hej@heywesele.pl');
     assert.deepEqual(list.allowed_origins, ['https://heywesele.pl', 'http://localhost:3000']);
     assert.equal(list.counts.subscribed, 0);

     await expectStatus(call('createNewsletterList', { workspaceId: ws.id, data: { name: 'Pary' } }, owner), 400);
     await expectStatus(call('createNewsletterList', { workspaceId: ws.id, data: { name: ' ' } }, owner), 400);
     await expectStatus(call('updateNewsletterList', { id: list.id, data: { allowed_origins: ['http://heywesele.pl'] } }, owner), 400);
     await expectStatus(call('updateNewsletterList', { id: list.id, data: { confirm_redirect_url: 'javascript:alert(1)' } }, owner), 400);
     await expectStatus(call('updateNewsletterList', { id: list.id, data: { from_email: 'nope' } }, owner), 400);
     await call('updateNewsletterList', { id: list.id, data: { confirm_redirect_url: 'https://heywesele.pl/dzieki' } }, owner);

     const seen = await call<any[]>('getNewsletterLists', ws.id, viewer);
     assert.equal(seen[0].confirm_redirect_url, 'https://heywesele.pl/dzieki');
     await expectStatus(call('getNewsletterSubscribers', { listId: list.id }, viewer), 403);

     const actions = (await call<any[]>('getOutreachAuditLog', ws.id, owner)).map((e) => e.action);
     assert.ok(actions.includes('newsletter.list_created') && actions.includes('newsletter.list_updated'));
});

test('newsletter: import keeps consent, skips duplicates, suppressions and unsubscribed', async () => {
     const { owner, sender, ws } = await setup();
     const db = getDb();
     const list = await call<any>('createNewsletterList', { workspaceId: ws.id, data: { name: 'Pary' } }, owner);
     await call('addOutreachSuppressions', { workspaceId: ws.id, values: ['blocked@x.pl', 'konkurencja.pl'] }, sender);

     await expectStatus(call('importNewsletterSubscribers', { listId: list.id, rows: [{ email: 'a@x.pl' }], consentText: 'tak' }, sender), 400);
     const consent = 'formularz na heywesele.pl, 2025';
     const first = await call<any>('importNewsletterSubscribers', {
          listId: list.id,
          consentText: consent,
          rows: [{ email: 'Anna@X.pl', name: 'Anna' }, { email: 'anna@x.pl' }, { email: 'blocked@x.pl' }, { email: 'ktos@konkurencja.pl' }, { email: 'zly-adres' }, { email: 'jan@y.pl' }],
     }, sender);
     assert.deepEqual(first, { added: 2, existing: 0, suppressed: 2, invalid: ['zly-adres'] });
     const anna = await db.newsletter_subscribers.findFirstOrThrow({ where: { email: 'anna@x.pl' } });
     assert.equal(anna.status, 'subscribed');
     assert.equal(anna.source, 'import');
     assert.equal(anna.consent_text, consent);
     assert.equal(anna.name, 'Anna');
     assert.ok(anna.consent_at && anna.confirmed_at);

     await call('unsubscribeNewsletterSubscriber', { listId: list.id, id: anna.id }, sender);
     const again = await call<any>('importNewsletterSubscribers', { listId: list.id, consentText: consent, rows: [{ email: 'anna@x.pl' }, { email: 'nowy@z.pl' }] }, sender);
     assert.deepEqual(again, { added: 1, existing: 1, suppressed: 0, invalid: [] });
     assert.equal((await db.newsletter_subscribers.findUniqueOrThrow({ where: { id: anna.id } })).status, 'unsubscribed');

     const lists = await call<any[]>('getNewsletterLists', ws.id, sender);
     assert.deepEqual(lists[0].counts, { pending: 0, subscribed: 2, unsubscribed: 1, bounced: 0, complained: 0 });

     const page = await call<any>('getNewsletterSubscribers', { listId: list.id, status: 'subscribed' }, sender);
     assert.equal(page.total, 2);
     const found = await call<any>('getNewsletterSubscribers', { listId: list.id, search: 'ANNA' }, sender);
     assert.deepEqual(found.items.map((s: any) => s.email), ['anna@x.pl']);

     await expectStatus(call('deleteNewsletterSubscriber', { listId: list.id, id: anna.id }, sender), 403);
     await call('deleteNewsletterSubscriber', { listId: list.id, id: anna.id }, owner);
     assert.equal(await db.newsletter_subscribers.count({ where: { id: anna.id } }), 0);
});

test('newsletter: 1000 addresses import in under 30 s and lists of other spaces stay hidden', async () => {
     const { owner, sender, ws } = await setup();
     const list = await call<any>('createNewsletterList', { workspaceId: ws.id, data: { name: 'Duża' } }, owner);
     const rows = Array.from({ length: 1000 }, (_, i) => ({ email: `osoba${i}@example.com`, name: `Osoba ${i}` }));
     const started = Date.now();
     const res = await call<any>('importNewsletterSubscribers', { listId: list.id, rows, consentText: 'lista klientów sklepu, zgoda w regulaminie' }, sender);
     assert.equal(res.added, 1000);
     assert.ok(Date.now() - started < 30_000);

     const other = await call<any>('createOutreachWorkspace', { name: 'Inna' }, owner);
     const otherList = await call<any>('createNewsletterList', { workspaceId: other.id, data: { name: 'Tajna' } }, owner);
     await expectStatus(call('getNewsletterSubscribers', { listId: otherList.id }, sender), 404);
     await expectStatus(call('importNewsletterSubscribers', { listId: otherList.id, rows, consentText: 'lista klientów sklepu' }, sender), 404);
});
