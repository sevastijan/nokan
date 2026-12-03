/**
 * Slack: the shared sender, MCP tools that notify, and the Slack routes
 * (send, install, callback, integration, disconnect) with their access rules.
 *
 * @module tests/db/slack
 */

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { useTestDatabase, createUser, createBoard, createTask, getDb } from './harness';
import { runAsUser, type CurrentUser } from '@/server/auth/current-user';
import { sendSlackNotification } from '@/app/lib/slack/sendSlackNotification';
import { NokanRepository, type TaskView } from '@/app/lib/mcp/repository';
import { createTask as createTaskTool, moveTask, addComment, updateTask } from '@/app/lib/mcp/tools/tasks';
import type { McpContext } from '@/app/lib/mcp/tool';
import type { SlackNotificationPayload } from '@/app/types/slackTypes';
import { createState, readState } from '@/server/http/signedState';
import * as send from '@/app/api/slack/send/route';
import * as install from '@/app/api/slack/install/route';
import * as callback from '@/app/api/slack/callback/route';
import * as integration from '@/app/api/slack/integration/route';
import * as disconnect from '@/app/api/slack/disconnect/route';

useTestDatabase();

const realFetch = globalThis.fetch;
before(() => {
     process.env.NEXTAUTH_SECRET = 'test-secret';
     process.env.NEXT_PUBLIC_APP_URL = 'https://nokan.test';
});
after(() => {
     globalThis.fetch = realFetch;
});

/**
 * @param reply - Slack API reply
 * @returns Fake fetch recording request bodies
 */
function fakeFetch(reply: Record<string, unknown>) {
     const calls: Array<{ url: string; body: string }> = [];
     const impl = (async (url: string, init: { body: string | URLSearchParams }) => {
          calls.push({ url: String(url), body: String(init.body) });
          return { json: async () => reply } as Response;
     }) as unknown as typeof fetch;
     return { impl, calls };
}

/**
 * @returns A board with an active Slack integration and its owner
 */
async function seedSlack() {
     const owner = await createUser({ name: 'Seb' });
     const board = await createBoard(owner, { title: 'HeyWesele', columns: ['To Do', 'In Progress'] });
     await getDb().slack_integrations.create({ data: { board_id: board.id, active: true, access_token: 'xoxb-test', channel_id: 'C1' } });
     return { owner, board };
}

test('sender posts to the board channel with the author name resolved and HTML stripped', async () => {
     const { owner, board } = await seedSlack();
     const { impl, calls } = fakeFetch({ ok: true });
     const payload: SlackNotificationPayload = { boardId: board.id, taskId: 't1', taskTitle: 'Landing FAQ', changeType: 'comment', changedBy: owner.id, details: '<p>Gotowe</p>' };
     assert.deepEqual(await sendSlackNotification(getDb(), payload, impl), { sent: true });
     const body = JSON.parse(calls[0].body);
     assert.equal(body.channel, 'C1');
     const text = JSON.stringify(body.blocks);
     assert.ok(text.includes('by Seb'));
     assert.ok(text.includes('Gotowe') && !text.includes('<p>'));
});

test('sender skips boards without integration, keeps non-UUID authors, deactivates on a revoked token', async () => {
     const { board } = await seedSlack();
     const other = await createBoard(await createUser());
     const ok = fakeFetch({ ok: true });
     assert.deepEqual(await sendSlackNotification(getDb(), { boardId: other.id, taskId: 't', taskTitle: 'x', changeType: 'status', changedBy: 'API' }, ok.impl), { sent: false, reason: 'no_integration' });
     assert.equal(ok.calls.length, 0);
     await sendSlackNotification(getDb(), { boardId: board.id, taskId: 't', taskTitle: 'x', changeType: 'comment', changedBy: 'ola@example.com', details: 'hi' }, ok.impl);
     assert.ok(ok.calls[0].body.includes('by ola@example.com'));

     const revoked = fakeFetch({ ok: false, error: 'token_revoked' });
     assert.deepEqual(await sendSlackNotification(getDb(), { boardId: board.id, taskId: 't', taskTitle: 'x', changeType: 'status', changedBy: 'API' }, revoked.impl), { sent: false, reason: 'deactivated' });
     assert.equal((await getDb().slack_integrations.findUnique({ where: { board_id: board.id } }))?.active, false);
});

test('MCP write tools notify; inaccessible boards and no-op moves do not', async () => {
     const seb = await createUser({ name: 'Seb', email: 'seb@example.com' });
     const board = await createBoard(seb, { title: 'HeyWesele', columns: ['To Do', 'In Progress'] });
     await getDb().priorities.create({ data: { id: 'p1', label: 'High', color: '#f00' } });
     const sent: SlackNotificationPayload[] = [];
     const ctx: McpContext = {
          user: { id: seb.id, email: seb.email, name: 'Seb' },
          clientId: 'c',
          requestId: 'r',
          repo: new NokanRepository(getDb(), seb.id),
          audit: async () => {},
          notify: async (p) => {
               sent.push(p);
          },
     };
     const denied = await createTaskTool.execute({ board_id: '00000000-0000-0000-0000-000000000000', title: 'x' }, ctx);
     assert.equal(denied.isError, true);
     assert.equal(sent.length, 0);

     const res = await createTaskTool.execute({ board_id: board.id, title: 'Landing FAQ' }, ctx);
     const taskId = (res.structuredContent as { task: TaskView }).task.id;
     assert.equal(sent.at(-1)?.changeType, 'task_created');
     await moveTask.execute({ task_id: taskId, column_title: 'To Do' }, ctx);
     assert.equal(sent.length, 1, 'same column: no notification');
     await moveTask.execute({ task_id: taskId, column_title: 'In Progress' }, ctx);
     assert.equal(sent.at(-1)?.changeType, 'status');
     await updateTask.execute({ task_id: taskId, priority: 'High' }, ctx);
     assert.equal(sent.at(-1)?.changeType, 'priority');
     await addComment.execute({ task_id: taskId, content: 'Gotowe' }, ctx);
     assert.equal(sent.at(-1)?.changeType, 'comment');
     assert.equal(sent.length, 4);
});

/**
 * @param user - Caller
 * @param fn - Handler call
 * @returns Response
 */
const as = (user: CurrentUser | null, fn: () => Promise<Response>) => runAsUser(user, fn);

test('send route: needs task access; author is always the caller', async () => {
     const { owner, board } = await seedSlack();
     const stranger = await createUser();
     const task = await createTask(board.id, board.columnIds[0], { title: 'Real title' });
     const { impl, calls } = fakeFetch({ ok: true });
     globalThis.fetch = impl;
     const req = (body: unknown) => new NextRequest('http://localhost/api/slack/send', { method: 'POST', body: JSON.stringify(body) });
     const body = { boardId: 'spoofed', taskId: task, taskTitle: 'Fake', changeType: 'comment', changedBy: 'CEO', details: 'hi' };

     assert.equal((await as(null, () => send.POST(req(body)))).status, 401);
     assert.equal((await as(stranger, () => send.POST(req(body)))).status, 404);
     assert.equal(calls.length, 0);
     const res = await as(owner, () => send.POST(req(body)));
     assert.deepEqual(await res.json(), { success: true });
     const text = calls[0].body;
     assert.ok(text.includes('by Seb') && !text.includes('CEO'));
     assert.ok(text.includes('Real title') && !text.includes('Fake'));
});

test('signed state: round trip, tamper and expiry are rejected', () => {
     process.env.NEXTAUTH_SECRET = 'test-secret';
     const state = createState({ boardId: 'b1', userId: 'u1' }, 1_000);
     assert.equal(readState<{ boardId: string }>(state, 2_000)?.boardId, 'b1');
     const [body, sig] = state.split('.');
     const forged = Buffer.from(JSON.stringify({ boardId: 'evil', userId: 'u1', exp: 9e15 })).toString('base64url');
     assert.equal(readState(`${forged}.${sig}`, 2_000), null);
     assert.equal(readState(`${body}.x${sig.slice(1)}`, 2_000), null);
     assert.equal(readState(state, 1_000 + 11 * 60 * 1000), null);
     assert.equal(readState(Buffer.from(JSON.stringify({ boardId: 'b1' })).toString('base64'), 2_000), null);
});

test('install + callback: owners only, signed state bound to the installing user, integration stored', async () => {
     const owner = await createUser({ role: 'OWNER' });
     const member = await createUser();
     const board = await createBoard(owner);
     await getDb().app_settings.createMany({ data: [{ key: 'slack_client_id', value: 'cid' }, { key: 'slack_client_secret', value: 'csecret' }] });

     const start = (u: CurrentUser) => as(u, () => install.GET(new NextRequest(`http://localhost/api/slack/install?boardId=${board.id}`)));
     assert.equal((await start(member)).status, 403);
     const redirect = await start(owner);
     assert.equal(redirect.status, 307);
     const state = new URL(redirect.headers.get('location')!).searchParams.get('state')!;
     assert.equal(readState<{ userId: string }>(state)?.userId, owner.id);

     const { impl, calls } = fakeFetch({ ok: true, access_token: 'xoxb-new', team: { id: 'T1', name: 'nokode' }, incoming_webhook: { channel_id: 'C9', channel: '#nokan' } });
     globalThis.fetch = impl;
     const cb = (u: CurrentUser | null, s: string) => as(u, () => callback.GET(new NextRequest(`http://localhost/api/slack/callback?code=abc&state=${encodeURIComponent(s)}`)));

     // Forged state (old unsigned base64 format) and another user's session are refused
     assert.match((await cb(owner, Buffer.from(JSON.stringify({ boardId: board.id })).toString('base64'))).headers.get('location')!, /dashboard\?slack=error/);
     assert.match((await cb(member, state)).headers.get('location')!, /slack=error/);
     assert.equal(calls.length, 0);

     const ok = await cb(owner, state);
     assert.equal(ok.headers.get('location'), `https://nokan.test/board/${board.id}?slack=connected`);
     assert.ok(calls[0].body.includes('client_secret=csecret'));
     const row = await getDb().slack_integrations.findUnique({ where: { board_id: board.id } });
     assert.equal(row?.access_token, 'xoxb-new');
     assert.equal(row?.channel_id, 'C9');

     const info = await as(member, () => integration.GET(new NextRequest(`http://localhost/api/slack/integration?boardId=${board.id}`)));
     assert.equal(info.status, 404, 'member without board access');
     const visible = await (await as(owner, () => integration.GET(new NextRequest(`http://localhost/api/slack/integration?boardId=${board.id}`)))).json();
     assert.equal(visible.integration.channel_name, '#nokan');
     assert.equal(visible.integration.access_token, undefined);

     const del = (u: CurrentUser) => as(u, () => disconnect.DELETE(new NextRequest(`http://localhost/api/slack/disconnect?boardId=${board.id}`, { method: 'DELETE' })));
     assert.equal((await del(member)).status, 403);
     assert.equal((await del(owner)).status, 200);
     assert.equal(await getDb().slack_integrations.count(), 0);
});
