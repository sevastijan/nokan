/**
 * Newsletter issues (NG-95): drafts, preview, test e-mail, sending in Resend
 * batches with an unsubscribe link and List-Unsubscribe headers in every
 * e-mail, resuming after a refused key, and skipping people who left.
 *
 * @module tests/db/newsletter-issues
 */

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, getDb } from './harness';
import { runNewsletterTick } from '../../src/server/newsletter/issues';

useTestDatabase();
process.env.NEXTAUTH_SECRET ??= 'test-secret-for-outreach';

/** Calls made to Resend. */
let calls: Array<{ url: string; body: any; headers: Record<string, string> }> = [];
/** Status Resend answers with (200 = accept). */
let answer = 200;
const realFetch = globalThis.fetch;

beforeEach(() => {
     calls = [];
     answer = 200;
     globalThis.fetch = (async (url: string, init: RequestInit) => {
          const body = JSON.parse(String(init.body));
          calls.push({ url: String(url), body, headers: init.headers as Record<string, string> });
          if (answer !== 200) return new Response(JSON.stringify({ message: `refused ${answer}` }), { status: answer });
          const data = Array.isArray(body) ? { data: body.map((_: unknown, i: number) => ({ id: `re-${calls.length}-${i}` })) } : { id: `re-${calls.length}` };
          return new Response(JSON.stringify(data), { status: 200 });
     }) as typeof fetch;
});
afterEach(() => {
     globalThis.fetch = realFetch;
});

/**
 * List with `count` subscribers and a Resend key.
 *
 * @param count - Subscribers.
 * @param name - Space name (unique per test).
 * @returns Fixtures.
 */
async function setup(count: number, name = 'HeyWesele') {
     const owner = await createUser({ role: 'OWNER' });
     const sender = await createUser();
     const ws = await call<any>('createOutreachWorkspace', { name, privacy_url: 'https://heywesele.pl/prywatnosc', legal_footer: 'INTR Sp. z o.o.' }, owner);
     await call('addOutreachMember', { workspaceId: ws.id, email: sender.email, role: 'sender' }, owner);
     const list = await call<any>('createNewsletterList', { workspaceId: ws.id, data: { name: 'Pary', from_name: 'HeyWesele', from_email: 'hej@heywesele.pl', reply_to: 'kontakt@heywesele.pl' } }, owner);
     await call('saveNewsletterResendKey', { workspaceId: ws.id, apiKey: 're_test_1234567890abcdef' }, owner);
     if (count) await call('importNewsletterSubscribers', { listId: list.id, consentText: 'formularz na heywesele.pl', rows: Array.from({ length: count }, (_, i) => ({ email: `p${i}@example.com` })) }, sender);
     const { id } = await call<any>('createNewsletterIssue', { listId: list.id, subject: 'Grudzień: 5 pomysłów' }, sender);
     await call('updateNewsletterIssue', { listId: list.id, id, data: { preheader: 'Krótko', body: '# Cześć\n\nZobacz [demo](https://heywesele.pl/demo).' } }, sender);
     return { owner, sender, ws, list, issueId: id };
}

test('newsletter issues: preview and test e-mail to the caller', async () => {
     const { sender, list, issueId } = await setup(3);
     const preview = await call<any>('previewNewsletterIssue', { listId: list.id, id: issueId }, sender);
     assert.equal(preview.recipients, 3);
     assert.match(preview.html, /<h1[^>]*>Cześć<\/h1>/);
     assert.match(preview.html, /Wypisz się z newslettera Pary/);
     assert.match(preview.text, /demo \(https:\/\/heywesele\.pl\/demo\)/);

     const res = await call<any>('sendNewsletterTest', { listId: list.id, id: issueId }, sender);
     assert.equal(res.to, sender.email);
     assert.equal(calls.length, 1);
     assert.equal(calls[0].body.subject, '[TEST] Grudzień: 5 pomysłów');
     assert.deepEqual(calls[0].body.to, [sender.email]);
     assert.equal(calls[0].body.reply_to, 'kontakt@heywesele.pl');
     assert.equal((await getDb().newsletter_deliveries.count()), 0);
});

test('newsletter issues: sends to every subscriber in batches of 100, each with its own unsubscribe link', async () => {
     const { sender, list, issueId } = await setup(250);
     const db = getDb();
     const res = await call<any>('sendNewsletterIssue', { listId: list.id, id: issueId }, sender);
     assert.equal(res.queued, 250);
     const batches = calls.filter((c) => c.url.endsWith('/emails/batch'));
     assert.deepEqual(batches.map((b) => b.body.length), [100, 100, 50]);
     assert.ok(batches.every((b) => /^newsletter-[0-9a-f]{40}$/.test(b.headers['idempotency-key'])));
     const all = batches.flatMap((b) => b.body);
     assert.equal(new Set(all.map((e: any) => e.to[0])).size, 250);
     for (const e of all) {
          const link = /https?:\/\/\S+\/n\/u\/\S+/.exec(e.text)![0];
          assert.equal(e.headers['List-Unsubscribe'], `<${link}>`);
          assert.equal(e.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
          assert.ok(e.html.includes(link));
     }
     assert.equal(new Set(all.map((e: any) => e.headers['List-Unsubscribe'])).size, 250);

     const issue = await call<any>('getNewsletterIssue', { listId: list.id, id: issueId }, sender);
     assert.equal(issue.status, 'sent');
     assert.equal(issue.deliveries.sent, 250);
     assert.ok(await db.newsletter_deliveries.findFirst({ where: { provider_message_id: { startsWith: 're-' } } }));

     await expectStatus(call('updateNewsletterIssue', { listId: list.id, id: issueId, data: { subject: 'x' } }, sender), 400);
     await expectStatus(call('sendNewsletterIssue', { listId: list.id, id: issueId }, sender), 400);
     await expectStatus(call('deleteNewsletterIssue', { listId: list.id, id: issueId }, sender), 400);
});

test('newsletter issues: refused key stops the issue, resume sends only the rest; people who left are skipped', async () => {
     const { sender, list, issueId } = await setup(5);
     const db = getDb();
     answer = 401;
     await call('sendNewsletterIssue', { listId: list.id, id: issueId }, sender);
     let issue = await db.newsletter_issues.findUniqueOrThrow({ where: { id: issueId } });
     assert.equal(issue.status, 'failed');
     assert.match(issue.last_error!, /Resend odrzucił klucz/);
     assert.equal(await db.newsletter_deliveries.count({ where: { status: 'queued' } }), 5);

     const leaver = await db.newsletter_subscribers.findFirstOrThrow({ where: { email: 'p0@example.com' } });
     await call('unsubscribeNewsletterSubscriber', { listId: list.id, id: leaver.id }, sender);
     answer = 200;
     calls = [];
     // The lease of the refused batch has to expire first
     await call('sendNewsletterIssue', { listId: list.id, id: issueId }, sender);
     await runNewsletterTick(db, { now: new Date(Date.now() + 3 * 60 * 1000) });
     const sentTo = calls.flatMap((c) => c.body).map((e: any) => e.to[0]);
     assert.equal(sentTo.length, 4);
     assert.ok(!sentTo.includes('p0@example.com'));
     issue = await db.newsletter_issues.findUniqueOrThrow({ where: { id: issueId } });
     assert.equal(issue.status, 'sent');
     assert.equal(await db.newsletter_deliveries.count({ where: { status: 'failed', error: 'wypisany przed wysyłką' } }), 1);
});

test('newsletter issues: validation errors from Resend fail the batch, empty lists cannot send', async () => {
     const { sender, list, issueId } = await setup(2);
     answer = 422;
     await call('sendNewsletterIssue', { listId: list.id, id: issueId }, sender);
     const issue = await getDb().newsletter_issues.findUniqueOrThrow({ where: { id: issueId } });
     assert.equal(issue.status, 'failed');
     assert.equal(await getDb().newsletter_deliveries.count({ where: { status: 'failed' } }), 2);

     const empty = await setup(0, 'Pusta');
     await expectStatus(call('sendNewsletterIssue', { listId: empty.list.id, id: empty.issueId }, empty.sender), 400);
     const viewer = await createUser();
     await call('addOutreachMember', { workspaceId: empty.ws.id, email: viewer.email, role: 'viewer' }, empty.owner);
     await expectStatus(call('getNewsletterIssues', empty.list.id, viewer), 403);
});

test('newsletter issues: a template and its fields are saved, validated and used by preview, test and sending (NG-114)', async () => {
     const { sender, list, issueId } = await setup(2, 'Szablony');
     const before = await call<any>('previewNewsletterIssue', { listId: list.id, id: issueId }, sender);
     const fresh = await call<any>('getNewsletterIssue', { listId: list.id, id: issueId }, sender);
     assert.equal(fresh.template, null);
     assert.deepEqual(fresh.content, {});

     const content = { heading: 'Nagłówek szablonu', rows: [{ title: 'Wiersz', note: 'Dopisek', aside: 'obok' }], button: { label: 'Otwórz', url: 'https://heywesele.pl/demo' } };
     await call('updateNewsletterIssue', { listId: list.id, id: issueId, data: { template: 'reminder', content } }, sender);
     const saved = await call<any>('getNewsletterIssue', { listId: list.id, id: issueId }, sender);
     assert.equal(saved.template, 'reminder');
     assert.deepEqual(saved.content, content);

     const preview = await call<any>('previewNewsletterIssue', { listId: list.id, id: issueId }, sender);
     assert.notEqual(preview.html, before.html);
     assert.match(preview.html, /<h1[^>]*>Nagłówek szablonu<\/h1>/);
     assert.ok(preview.html.includes('href="https://heywesele.pl/demo"'));
     assert.ok(preview.text.includes('Otwórz: https://heywesele.pl/demo'));

     // Refused values leave the saved draft untouched
     await expectStatus(call('updateNewsletterIssue', { listId: list.id, id: issueId, data: { template: 'no-such' } }, sender), 400);
     await expectStatus(call('updateNewsletterIssue', { listId: list.id, id: issueId, data: { content: { button: { label: 'x', url: 'javascript:alert(1)' } } } }, sender), 400);
     await expectStatus(call('updateNewsletterIssue', { listId: list.id, id: issueId, data: { content: { image: { url: 'http://heywesele.pl/a.png', alt: 'a' } } } }, sender), 400);
     assert.deepEqual((await call<any>('getNewsletterIssue', { listId: list.id, id: issueId }, sender)).content, content);

     await call('sendNewsletterTest', { listId: list.id, id: issueId }, sender);
     assert.ok(calls[0].body.html.includes('Nagłówek szablonu'));
     calls = [];
     await call('sendNewsletterIssue', { listId: list.id, id: issueId }, sender);
     const sent = calls.flatMap((c) => c.body);
     assert.equal(sent.length, 2);
     for (const e of sent) {
          assert.ok(e.html.includes('Nagłówek szablonu') && e.text.includes('Nagłówek szablonu'));
          const link = /https?:\/\/\S+\/n\/u\/\S+/.exec(e.text)![0];
          assert.ok(e.html.includes(link));
     }

     // Clearing the template brings the old look back
     const other = await call<any>('createNewsletterIssue', { listId: list.id, subject: 'Drugie' }, sender);
     await call('updateNewsletterIssue', { listId: list.id, id: other.id, data: { body: 'Treść', template: 'feature', content } }, sender);
     const legacy = await call<any>('previewNewsletterIssue', { listId: list.id, id: other.id }, sender);
     await call('updateNewsletterIssue', { listId: list.id, id: other.id, data: { template: null } }, sender);
     const cleared = await call<any>('previewNewsletterIssue', { listId: list.id, id: other.id }, sender);
     assert.notEqual(cleared.html, legacy.html);
     assert.doesNotMatch(cleared.html, /Nagłówek szablonu/);
     assert.match(cleared.html, /Wypisz się z newslettera Pary/);
});
