/**
 * Small authenticated routes: board statuses, push subscriptions, user roles
 * and workspace settings.
 *
 * @module tests/db/routes-settings
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { useTestDatabase, createUser, createBoard, getDb } from './harness';
import { runAsUser, type CurrentUser } from '@/server/auth/current-user';
import * as statuses from '@/app/api/statuses/route';
import * as push from '@/app/api/push/subscribe/route';
import * as role from '@/app/api/users/[id]/role/route';
import * as settings from '@/app/api/app-settings/route';

useTestDatabase();

/**
 * @param user - Caller
 * @param fn - Handler call
 * @returns Status and JSON body
 */
async function as(user: CurrentUser | null, fn: () => Promise<Response>): Promise<{ status: number; body: any }> {
     const res = await runAsUser(user, fn);
     return { status: res.status, body: await res.json() };
}

/**
 * @param method - HTTP method
 * @param url - Path and query
 * @param json - JSON body
 * @returns Request
 */
const req = (method: string, url: string, json?: unknown) => new NextRequest(`http://localhost${url}`, { method, body: json === undefined ? undefined : JSON.stringify(json) });

test('statuses: board members list and edit; strangers 404; clients read only; anonymous 401', async () => {
     const owner = await createUser();
     const client = await createUser({ role: 'CLIENT' });
     const stranger = await createUser();
     const board = await createBoard(owner);
     await getDb().board_clients.create({ data: { board_id: board.id, client_id: client.id } });
     await getDb().statuses.deleteMany({ where: { board_id: board.id } });

     assert.equal((await as(null, () => statuses.GET(req('GET', `/api/statuses?board_id=${board.id}`)))).status, 401);
     assert.equal((await as(stranger, () => statuses.GET(req('GET', `/api/statuses?board_id=${board.id}`)))).status, 404);
     assert.equal((await as(stranger, () => statuses.POST(req('POST', '/api/statuses', { board_id: board.id, label: 'X' })))).status, 404);
     assert.equal((await as(client, () => statuses.POST(req('POST', '/api/statuses', { board_id: board.id, label: 'X' })))).status, 403);

     const b = await as(owner, () => statuses.POST(req('POST', '/api/statuses', { board_id: board.id, label: 'Blocked', color: '#ff0000', order_index: 2 })));
     const a = await as(owner, () => statuses.POST(req('POST', '/api/statuses', { board_id: board.id, label: 'New', color: 'red' })));
     assert.equal(a.body.color, '#94a3b8', 'invalid colors fall back to the default');
     const listed = await as(client, () => statuses.GET(req('GET', `/api/statuses?board_id=${board.id}`)));
     assert.deepEqual(listed.body.map((s: any) => s.label), ['New', 'Blocked']);

     assert.equal((await as(stranger, () => statuses.PATCH(req('PATCH', '/api/statuses', { id: b.body.id, label: 'hack' })))).status, 404);
     const patched = await as(owner, () => statuses.PATCH(req('PATCH', '/api/statuses', { id: b.body.id, label: 'Waiting' })));
     assert.equal(patched.body.label, 'Waiting');
     assert.equal((await as(stranger, () => statuses.DELETE(req('DELETE', `/api/statuses?id=${b.body.id}`)))).status, 404);
     assert.equal((await as(owner, () => statuses.DELETE(req('DELETE', `/api/statuses?id=${b.body.id}`)))).status, 200);
     assert.equal(await getDb().statuses.count({ where: { board_id: board.id } }), 1);
});

test('push subscriptions: upsert per user and endpoint, delete only own', async () => {
     const me = await createUser();
     const other = await createUser();
     const sub = { endpoint: 'https://push.example/1', keys: { p256dh: 'k1', auth: 'a1' } };
     assert.equal((await as(me, () => push.POST(req('POST', '/api/push/subscribe', { subscription: { endpoint: 'http://x' } })))).status, 400);
     await as(me, () => push.POST(req('POST', '/api/push/subscribe', { subscription: sub })));
     await as(me, () => push.POST(req('POST', '/api/push/subscribe', { subscription: { ...sub, keys: { p256dh: 'k2', auth: 'a2' } } })));
     await as(other, () => push.POST(req('POST', '/api/push/subscribe', { subscription: sub })));
     assert.equal(await getDb().push_subscriptions.count(), 2);
     assert.equal((await getDb().push_subscriptions.findFirst({ where: { user_id: me.id } }))?.p256dh, 'k2');
     await as(me, () => push.DELETE(req('DELETE', '/api/push/subscribe', { endpoint: sub.endpoint })));
     assert.equal(await getDb().push_subscriptions.count({ where: { user_id: other.id } }), 1);
     assert.equal(await getDb().push_subscriptions.count({ where: { user_id: me.id } }), 0);
});

test('roles: owners only, valid roles only', async () => {
     const owner = await createUser({ role: 'OWNER' });
     const pm = await createUser({ role: 'PROJECT_MANAGER' });
     const target = await createUser();
     const put = (u: CurrentUser, id: string, r: unknown) => as(u, () => role.PUT(req('PUT', `/api/users/${id}/role`, { role: r }), { params: Promise.resolve({ id }) }));
     assert.equal((await put(pm, target.id, 'OWNER')).status, 403);
     assert.equal((await put(owner, target.id, 'GOD')).status, 400);
     assert.equal((await put(owner, '00000000-0000-0000-0000-000000000000', 'MEMBER')).status, 404);
     assert.equal((await put(owner, target.id, 'PROJECT_MANAGER')).status, 200);
     assert.equal((await getDb().users.findUnique({ where: { id: target.id } }))?.role, 'PROJECT_MANAGER');
});

test('app settings: secrets visible to owners only; owners write known keys only', async () => {
     const owner = await createUser({ role: 'OWNER' });
     const member = await createUser();
     assert.equal((await as(member, () => settings.PUT(req('PUT', '/api/app-settings', { key: 'slack_client_secret', value: 's' })))).status, 403);
     assert.equal((await as(owner, () => settings.PUT(req('PUT', '/api/app-settings', { key: 'evil', value: 's' })))).status, 400);
     await as(owner, () => settings.PUT(req('PUT', '/api/app-settings', { key: 'slack_client_id', value: 'cid' })));
     await as(owner, () => settings.PUT(req('PUT', '/api/app-settings', { key: 'slack_client_secret', value: 'sec' })));
     await as(owner, () => settings.PUT(req('PUT', '/api/app-settings', { key: 'slack_client_secret', value: 'sec2' })));
     assert.deepEqual((await as(member, () => settings.GET())).body.settings, { slack_client_id: 'cid', slack_client_secret: '' });
     assert.deepEqual((await as(owner, () => settings.GET())).body.settings, { slack_client_id: 'cid', slack_client_secret: 'sec2' });
     assert.equal((await as(null, () => settings.GET())).status, 401);
});
