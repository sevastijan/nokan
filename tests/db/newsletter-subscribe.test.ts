/**
 * Public newsletter subscription (NG-94): double opt-in through Resend,
 * origin checks, throttling, honeypot, confirmation and unsubscribe links,
 * and the Resend key settings.
 *
 * @module tests/db/newsletter-subscribe
 */

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, getDb } from './harness';
import { POST as subscribePost, OPTIONS as subscribeOptions } from '../../src/app/api/newsletter/subscribe/route';
import { GET as confirmGet, POST as confirmPost } from '../../src/app/n/c/[token]/route';
import { GET as unsubGet, POST as unsubPost } from '../../src/app/n/u/[token]/route';

useTestDatabase();
process.env.NEXTAUTH_SECRET ??= 'test-secret-for-outreach';

/** E-mails "sent" to Resend during a test. */
let sent: Array<{ url: string; body: any; headers: Record<string, string> }> = [];
const realFetch = globalThis.fetch;
let ipCounter = 0;

beforeEach(() => {
     sent = [];
     globalThis.fetch = (async (url: string, init: RequestInit) => {
          sent.push({ url: String(url), body: JSON.parse(String(init.body)), headers: init.headers as Record<string, string> });
          return new Response(JSON.stringify({ id: `re-${sent.length}` }), { status: 200, headers: { 'content-type': 'application/json' } });
     }) as typeof fetch;
});
afterEach(() => {
     globalThis.fetch = realFetch;
});

/**
 * @param body - JSON body.
 * @param origin - Origin header, or null for server-to-server calls.
 * @returns Response of the subscribe endpoint.
 */
function post(body: Record<string, string>, origin: string | null = 'https://heywesele.pl') {
     ipCounter += 1;
     const headers: Record<string, string> = { 'content-type': 'application/json', 'x-forwarded-for': `10.0.0.${ipCounter}` };
     if (origin) headers.origin = origin;
     return subscribePost(new Request('http://x/api/newsletter/subscribe', { method: 'POST', headers, body: JSON.stringify(body) }));
}

/**
 * @param url - Link from an e-mail.
 * @returns Route context for the token in it.
 */
const ctx = (url: string) => ({ params: Promise.resolve({ token: url.split('/').pop()! }) });

/**
 * Space with a configured list.
 *
 * @param withKey - Whether to save a Resend key.
 * @returns Fixtures.
 */
async function setup(withKey = true) {
     const owner = await createUser({ role: 'OWNER' });
     const ws = await call<any>('createOutreachWorkspace', { name: 'HeyWesele', privacy_url: 'https://heywesele.pl/polityka', legal_footer: 'INTR Sp. z o.o.' }, owner);
     const list = await call<any>('createNewsletterList', { workspaceId: ws.id, data: { name: 'Pary', from_name: 'HeyWesele', from_email: 'hej@heywesele.pl', allowed_origins: ['https://heywesele.pl'] } }, owner);
     if (withKey) await call('saveNewsletterResendKey', { workspaceId: ws.id, apiKey: 're_test_1234567890abcdef' }, owner);
     return { owner, ws, list };
}

test('newsletter subscribe: double opt-in from an allowed site', async () => {
     const { owner, list } = await setup();
     const db = getDb();
     await call('updateNewsletterList', { id: list.id, data: { confirm_redirect_url: 'https://heywesele.pl/dzieki' } }, owner);

     const pre = await subscribeOptions(new Request('http://x', { method: 'OPTIONS', headers: { origin: 'https://heywesele.pl' } }));
     assert.equal(pre.headers.get('access-control-allow-origin'), 'https://heywesele.pl');

     const res = await post({ key: list.public_key, email: 'Anna@X.pl', name: 'Anna', consent: 'Chcę dostawać newsletter Pary' });
     assert.equal(res.status, 200);
     assert.equal(res.headers.get('access-control-allow-origin'), 'https://heywesele.pl');
     const row = await db.newsletter_subscribers.findFirstOrThrow({ where: { email: 'anna@x.pl' } });
     assert.equal(row.status, 'pending');
     assert.equal(row.source, 'form');
     assert.equal(row.consent_text, 'Chcę dostawać newsletter Pary');

     assert.equal(sent.length, 1);
     assert.equal(sent[0].url, 'https://api.resend.com/emails');
     assert.equal(sent[0].headers.authorization, 'Bearer re_test_1234567890abcdef');
     assert.equal(sent[0].body.from, '"HeyWesele" <hej@heywesele.pl>');
     assert.deepEqual(sent[0].body.to, ['anna@x.pl']);
     assert.match(sent[0].body.subject, /Potwierdź zapis: Pary/);
     assert.match(sent[0].body.text, /INTR Sp\. z o\.o\./);
     const link = /https?:\/\/\S+\/n\/c\/[^\s"]+/.exec(sent[0].body.text)![0];

     const page = await confirmGet(new Request(link), ctx(link));
     assert.match(await page.text(), /Potwierdzam zapis/);
     assert.equal((await db.newsletter_subscribers.findUniqueOrThrow({ where: { id: row.id } })).status, 'pending');

     const done = await confirmPost(new Request(link, { method: 'POST' }), ctx(link));
     assert.equal(done.status, 303);
     assert.equal(done.headers.get('location'), 'https://heywesele.pl/dzieki');
     const confirmed = await db.newsletter_subscribers.findUniqueOrThrow({ where: { id: row.id } });
     assert.equal(confirmed.status, 'subscribed');
     assert.ok(confirmed.confirmed_at);

     // Already subscribed: same answer, no e-mail
     assert.equal((await post({ key: list.public_key, email: 'anna@x.pl' })).status, 200);
     assert.equal(sent.length, 1);
});

test('newsletter subscribe: refuses unknown lists, foreign sites, bad input; throttles and ignores bots', async () => {
     const { list, ws } = await setup();
     const db = getDb();
     assert.equal((await post({ key: 'nl_nope_nope_nope', email: 'a@x.pl' })).status, 404);
     assert.equal((await post({ key: list.public_key, email: 'a@x.pl' }, 'https://evil.example')).status, 403);
     assert.equal((await post({ key: list.public_key, email: 'zly' })).status, 400);
     assert.equal((await post({ key: list.public_key, email: 'bot@x.pl', website: 'http://spam' })).status, 200);
     assert.equal(await db.newsletter_subscribers.count(), 0);

     // Server-to-server call without Origin is accepted
     assert.equal((await post({ key: list.public_key, email: 'jan@y.pl' }, null)).status, 200);
     assert.equal((await post({ key: list.public_key, email: 'jan@y.pl' }, null)).status, 200);
     assert.equal(sent.length, 1, 'second confirmation within 10 minutes is throttled');

     const owner = await createUser({ role: 'OWNER' });
     await call('addOutreachSuppressions', { workspaceId: ws.id, values: ['konkurencja.pl'] }, owner);
     assert.equal((await post({ key: list.public_key, email: 'ktos@konkurencja.pl' })).status, 200);
     assert.equal(await db.newsletter_subscribers.count({ where: { email: 'ktos@konkurencja.pl' } }), 0);
     assert.equal(sent.length, 1);

     const form = await subscribePost(new Request('http://x', { method: 'POST', headers: { origin: 'https://heywesele.pl', accept: 'text/html', 'content-type': 'application/x-www-form-urlencoded', 'x-forwarded-for': '10.9.9.9' }, body: `key=${list.public_key}&email=ola%40z.pl` }));
     assert.equal(form.status, 200);
     assert.match(await form.text(), /Sprawdź skrzynkę/);
});

test('newsletter subscribe: 503 without a Resend key; unsubscribe link wins over an old confirmation link', async () => {
     const { owner, ws, list } = await setup(false);
     const db = getDb();
     assert.equal((await post({ key: list.public_key, email: 'a@x.pl' })).status, 503);
     await call('saveNewsletterResendKey', { workspaceId: ws.id, apiKey: 're_test_1234567890abcdef' }, owner);
     await post({ key: list.public_key, email: 'a@x.pl' });
     const confirm = /https?:\/\/\S+\/n\/c\/[^\s"]+/.exec(sent[0].body.text)![0];
     const row = await db.newsletter_subscribers.findFirstOrThrow({ where: { email: 'a@x.pl' } });
     const { newsletterUnsubscribeUrl } = await import('../../src/server/newsletter/links');
     const unsub = newsletterUnsubscribeUrl(row.id);

     const page = await unsubGet(new Request(unsub), ctx(unsub));
     assert.match(await page.text(), /Wypisz mnie/);
     const oneClick = await unsubPost(new Request(unsub, { method: 'POST', body: 'List-Unsubscribe=One-Click' }), ctx(unsub));
     assert.equal(oneClick.status, 200);
     assert.equal((await db.newsletter_subscribers.findUniqueOrThrow({ where: { id: row.id } })).status, 'unsubscribed');

     await confirmPost(new Request(confirm, { method: 'POST' }), ctx(confirm));
     assert.equal((await db.newsletter_subscribers.findUniqueOrThrow({ where: { id: row.id } })).status, 'unsubscribed');
     const forged = `${row.id}.AAAAAAAAAAAAAAAAAAAAAA`;
     assert.equal((await confirmPost(new Request('http://x', { method: 'POST' }), ctx(`x/${forged}`))).status, 404);
});

test('newsletter settings: key is validated, encrypted and never returned', async () => {
     const { owner, ws } = await setup(false);
     const sender = await createUser();
     await call('addOutreachMember', { workspaceId: ws.id, email: sender.email, role: 'sender' }, owner);
     await expectStatus(call('saveNewsletterResendKey', { workspaceId: ws.id, apiKey: 're_test_1234567890abcdef' }, sender), 403);
     await expectStatus(call('saveNewsletterResendKey', { workspaceId: ws.id, apiKey: 'sk_live_123' }, owner), 400);
     await call('saveNewsletterResendKey', { workspaceId: ws.id, apiKey: 're_test_1234567890abcdef' }, owner);
     const stored = await getDb().outreach_workspaces.findUniqueOrThrow({ where: { id: ws.id } });
     assert.ok(stored.newsletter_resend_key?.startsWith('v1:'));
     const settings = await call<any>('getNewsletterSettings', ws.id, owner);
     assert.equal(settings.resend_configured, true);
     assert.doesNotMatch(JSON.stringify(settings), /re_test/);
     assert.match(settings.webhook_url, new RegExp(`/api/newsletter/webhook/${ws.id}$`));
     await call('saveNewsletterResendKey', { workspaceId: ws.id, apiKey: '' }, owner);
     assert.equal((await call<any>('getNewsletterSettings', ws.id, owner)).resend_configured, false);
});
