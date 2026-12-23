/**
 * Realtime: database triggers -> LISTEN -> hub routing, presence, typing route.
 *
 * @module tests/db/realtime
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, createUser, createBoard, getDb } from './harness';
import { TEST_URL } from './env';
import { RealtimeHub, DbChangeListener, routeDbChange, type DbChange, type RealtimeEvent } from '@/server/realtime/hub';

useTestDatabase();

/**
 * Waits until the predicate holds or the timeout passes.
 *
 * @param predicate - Condition
 * @param ms - Timeout
 */
async function waitFor(predicate: () => boolean, ms = 3000): Promise<void> {
     const start = Date.now();
     while (!predicate()) {
          if (Date.now() - start > ms) throw new Error('timeout');
          await new Promise((r) => setTimeout(r, 20));
     }
}

test('hub: presence on connect/disconnect, delivery only to the given users', () => {
     const hub = new RealtimeHub();
     const a: RealtimeEvent[] = [];
     const b: RealtimeEvent[] = [];
     const offA = hub.connect('a', (e) => a.push(e));
     const offB = hub.connect('b', (e) => b.push(e));
     assert.deepEqual(hub.onlineUserIds().sort(), ['a', 'b']);
     assert.deepEqual(a.at(-1), { type: 'presence', userIds: ['a', 'b'] });

     hub.deliver(['b'], { type: 'notification', id: '1', message: 'hi' });
     assert.equal(b.at(-1)?.type, 'notification');
     assert.notEqual(a.at(-1)?.type, 'notification');

     // A second tab does not re-announce; closing one of two tabs keeps the user online
     const offB2 = hub.connect('b', () => {});
     offB2();
     assert.deepEqual(hub.onlineUserIds().sort(), ['a', 'b']);
     offB();
     assert.deepEqual(a.at(-1), { type: 'presence', userIds: ['a'] });
     offA();
     assert.deepEqual(hub.onlineUserIds(), []);
});

test('triggers + LISTEN: notifications go to their user, chat changes to channel members only', async () => {
     const a = await createUser({ name: 'A' });
     const b = await createUser({ name: 'B' });
     const outsider = await createUser();
     const ch = await call<any>('createGroupChannel', { name: 'G', memberIds: [a.id, b.id], createdBy: a.id }, a);

     const hub = new RealtimeHub();
     const got = new Map<string, RealtimeEvent[]>([[a.id, []], [b.id, []], [outsider.id, []]]);
     for (const [id, list] of got) hub.connect(id, (e) => e.type !== 'presence' && list.push(e));

     const changes: DbChange[] = [];
     const listener = new DbChangeListener(TEST_URL, (change) => {
          changes.push(change);
          void routeDbChange(hub, getDb(), change);
     });
     await listener.start();
     try {
          const board = await createBoard(a, { members: [b] });
          await call('addNotification', { user_id: b.id, type: 'x', board_id: board.id, message: 'ping' }, a);
          await waitFor(() => got.get(b.id)!.some((e) => e.type === 'notification'));
          assert.equal(got.get(a.id)!.length, 0);

          const m = await call<any>('sendMessage', { channelId: ch.id, userId: a.id, content: 'hello' }, a);
          await waitFor(() => got.get(b.id)!.some((e) => e.type === 'chat_message'));
          const ev = got.get(b.id)!.find((e) => e.type === 'chat_message') as Extract<RealtimeEvent, { type: 'chat_message' }>;
          assert.equal(ev.op, 'INSERT');
          assert.equal(ev.preview, 'hello');
          assert.equal(ev.channelId, ch.id);
          assert.ok(got.get(a.id)!.some((e) => e.type === 'chat_message'));

          await call('toggleReaction', { messageId: m.id, userId: b.id, emoji: 'x', channelId: ch.id }, b);
          await waitFor(() => got.get(a.id)!.some((e) => e.type === 'chat_reaction'));

          await call('addChannelMember', { channelId: ch.id, userId: outsider.id, currentUserId: a.id }, a);
          await waitFor(() => got.get(outsider.id)!.some((e) => e.type === 'chat_membership'));
          assert.ok(!got.get(outsider.id)!.some((e) => e.type === 'notification' || e.type === 'chat_reaction'));
          assert.ok(changes.every((c) => JSON.stringify(c).length < 8000));
     } finally {
          await listener.stop();
     }
});

test('typing route: members only, delivered to other members of the channel', async () => {
     const { runAsUser } = await import('@/server/auth/current-user');
     const { getHub, stopRealtime } = await import('@/server/realtime/hub');
     const { POST } = await import('@/app/api/realtime/typing/route');
     const a = await createUser({ name: 'A' });
     const b = await createUser({ name: 'B' });
     const outsider = await createUser();
     const ch = await call<any>('createGroupChannel', { name: 'G', memberIds: [a.id, b.id], createdBy: a.id }, a);

     const seen: RealtimeEvent[] = [];
     const own: RealtimeEvent[] = [];
     const offB = getHub().connect(b.id, (e) => seen.push(e));
     const offA = getHub().connect(a.id, (e) => own.push(e));
     const post = (body: unknown) => new Request('http://x/api/realtime/typing', { method: 'POST', body: JSON.stringify(body) });
     try {
          assert.equal((await runAsUser(a, () => POST(post({ channelId: ch.id, name: 'Ala' })))).status, 200);
          assert.deepEqual(seen.find((e) => e.type === 'typing'), { type: 'typing', channelId: ch.id, userId: a.id, name: 'Ala' });
          assert.ok(!own.some((e) => e.type === 'typing'));
          assert.notEqual((await runAsUser(outsider, () => POST(post({ channelId: ch.id })))).status, 200);
          assert.equal((await runAsUser(a, () => POST(post({})))).status, 400);
     } finally {
          offA();
          offB();
          await stopRealtime();
     }
});
