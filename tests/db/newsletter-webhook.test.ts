/**
 * Resend webhook of a space (NG-96): signature, delivered / bounced /
 * complained events, bounced confirmation e-mails, issue stats with
 * unsubscribes, and that bounced addresses are left out of the next issue.
 *
 * @module tests/db/newsletter-webhook
 */

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { useTestDatabase, call, expectStatus, createUser, getDb } from './harness';
import { POST as webhook } from '../../src/app/api/newsletter/webhook/[workspaceId]/route';

useTestDatabase();
process.env.NEXTAUTH_SECRET ??= 'test-secret-for-outreach';

const SECRET = `whsec_${Buffer.from('webhook-signing-key-for-tests-123').toString('base64')}`;
const realFetch = globalThis.fetch;
let batches: any[][] = [];

beforeEach(() => {
     batches = [];
     globalThis.fetch = (async (_url: string, init: RequestInit) => {
          const body = JSON.parse(String(init.body));
          if (Array.isArray(body)) batches.push(body);
          const data = Array.isArray(body) ? { data: body.map((_: unknown, i: number) => ({ id: `re-${batches.length}-${i}` })) } : { id: 're-single' };
          return new Response(JSON.stringify(data), { status: 200 });
     }) as typeof fetch;
});
afterEach(() => {
     globalThis.fetch = realFetch;
});

/**
 * Posts a signed event.
 *
 * @param workspaceId - Space.
 * @param event - Event body.
 * @param secret - Signing secret (wrong one for negative tests).
 * @returns Response.
 */
function post(workspaceId: string, event: unknown, secret = SECRET) {
     const body = JSON.stringify(event);
     const id = `msg_${Math.random().toString(36).slice(2)}`;
     const ts = Math.floor(Date.now() / 1000);
     const sig = createHmac('sha256', Buffer.from(secret.slice(6), 'base64')).update(`${id}.${ts}.${body}`).digest('base64');
     return webhook(new Request('http://x', { method: 'POST', body, headers: { 'svix-id': id, 'svix-timestamp': String(ts), 'svix-signature': `v1,${sig}` } }), { params: Promise.resolve({ workspaceId }) });
}

test('newsletter webhook: delivered, bounced, complained update deliveries, subscribers and stats', async () => {
     const db = getDb();
     const owner = await createUser({ role: 'OWNER' });
     const ws = await call<any>('createOutreachWorkspace', { name: 'HeyWesele' }, owner);
     const list = await call<any>('createNewsletterList', { workspaceId: ws.id, data: { name: 'Pary', from_email: 'hej@heywesele.pl' } }, owner);
     await call('saveNewsletterResendKey', { workspaceId: ws.id, apiKey: 're_test_1234567890abcdef' }, owner);
     await call('importNewsletterSubscribers', { listId: list.id, consentText: 'formularz na heywesele.pl', rows: ['a', 'b', 'c', 'd'].map((x) => ({ email: `${x}@x.pl` })) }, owner);
     const { id: issueId } = await call<any>('createNewsletterIssue', { listId: list.id, subject: 'Wydanie 1' }, owner);
     await call('updateNewsletterIssue', { listId: list.id, id: issueId, data: { body: 'Treść' } }, owner);

     // No secret yet: 404; wrong secret: 401
     assert.equal((await post(ws.id, { type: 'email.delivered' })).status, 404);
     await expectStatus(call('saveNewsletterWebhookSecret', { workspaceId: ws.id, secret: 'nope' }, owner), 400);
     await call('saveNewsletterWebhookSecret', { workspaceId: ws.id, secret: SECRET }, owner);
     assert.equal((await post(ws.id, { type: 'email.delivered' }, `whsec_${Buffer.from('other-key-other-key-other').toString('base64')}`)).status, 401);
     assert.equal((await call<any>('getNewsletterSettings', ws.id, owner)).webhook_configured, true);

     await call('sendNewsletterIssue', { listId: list.id, id: issueId }, owner);
     const byEmail = Object.fromEntries(batches[0].map((e: any, i: number) => [e.to[0], { id: `re-1-${i}`, delivery: e.tags.find((t: any) => t.name === 'delivery').value }]));

     assert.equal((await (await post(ws.id, { type: 'email.delivered', data: { email_id: byEmail['a@x.pl'].id } })).json()).outcome, 'delivered');
     assert.equal((await (await post(ws.id, { type: 'email.bounced', data: { email_id: byEmail['b@x.pl'].id } })).json()).outcome, 'bounced');
     // Tags as an object also work when the message id is unknown
     assert.equal((await (await post(ws.id, { type: 'email.complained', data: { email_id: 'unknown', tags: { delivery: byEmail['c@x.pl'].delivery } } })).json()).outcome, 'complained');
     assert.equal((await (await post(ws.id, { type: 'email.opened', data: {} })).json()).outcome, 'ignored');

     const status = async (email: string) => (await db.newsletter_subscribers.findFirstOrThrow({ where: { email } })).status;
     assert.equal(await status('b@x.pl'), 'bounced');
     assert.equal(await status('c@x.pl'), 'complained');

     const d = await db.newsletter_subscribers.findFirstOrThrow({ where: { email: 'd@x.pl' } });
     await call('unsubscribeNewsletterSubscriber', { listId: list.id, id: d.id }, owner);
     const [summary] = await call<any[]>('getNewsletterIssues', list.id, owner);
     assert.deepEqual(summary.deliveries, { queued: 0, sent: 1, delivered: 1, bounced: 1, complained: 1, failed: 0 });
     assert.equal(summary.unsubscribes, 1);

     // Next issue goes only to the one address still subscribed
     const { id: second } = await call<any>('createNewsletterIssue', { listId: list.id, subject: 'Wydanie 2' }, owner);
     await call('updateNewsletterIssue', { listId: list.id, id: second, data: { body: 'Treść 2' } }, owner);
     await call('sendNewsletterIssue', { listId: list.id, id: second }, owner);
     assert.deepEqual(batches[1].map((e: any) => e.to[0]), ['a@x.pl']);

     // Events of another space do not touch this one
     const other = await call<any>('createOutreachWorkspace', { name: 'Inna' }, owner);
     await call('saveNewsletterWebhookSecret', { workspaceId: other.id, secret: SECRET }, owner);
     assert.equal((await (await post(other.id, { type: 'email.bounced', data: { email_id: byEmail['a@x.pl'].id } })).json()).outcome, 'ignored');
     assert.equal(await status('a@x.pl'), 'subscribed');
});

test('newsletter webhook: a bounced confirmation e-mail marks the pending address', async () => {
     const db = getDb();
     const owner = await createUser({ role: 'OWNER' });
     const ws = await call<any>('createOutreachWorkspace', { name: 'Nokode' }, owner);
     const list = await call<any>('createNewsletterList', { workspaceId: ws.id, data: { name: 'Fractional CTO' } }, owner);
     await call('saveNewsletterWebhookSecret', { workspaceId: ws.id, secret: SECRET }, owner);
     await db.newsletter_subscribers.create({ data: { list_id: list.id, email: 'typo@gmial.com', status: 'pending', source: 'form' } });
     const res = await post(ws.id, { type: 'email.bounced', data: { email_id: 'confirm-1', to: ['Typo@gmial.com'] } });
     assert.equal((await res.json()).outcome, 'bounced');
     assert.equal((await db.newsletter_subscribers.findFirstOrThrow({ where: { email: 'typo@gmial.com' } })).status, 'bounced');
});
