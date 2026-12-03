/**
 * Chat procedures and chat events.
 *
 * @module tests/db/chat
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, getDb } from './harness';
import { subscribeChatEvents, type ChatEvent } from '@/server/realtime/chatEvents';

useTestDatabase();

test('DM: created once and reused; members only', async () => {
     const a = await createUser({ name: 'A' });
     const b = await createUser({ name: 'B' });
     const c = await createUser();
     const dm = await call<any>('createDmChannel', { currentUserId: a.id, otherUserId: b.id }, a);
     const again = await call<any>('createDmChannel', { currentUserId: b.id, otherUserId: a.id }, b);
     assert.equal(dm.type, 'dm');
     assert.equal(again.id, dm.id);
     assert.equal(await getDb().chat_channels.count(), 1);
     await expectStatus(call('getChannelMessages', { channelId: dm.id }, c), 404);
     await expectStatus(call('createDmChannel', { currentUserId: b.id, otherUserId: c.id }, a), 403);
     await expectStatus(call('addChannelMember', { channelId: dm.id, userId: c.id, currentUserId: a.id }, a), 400);
});

test('messages: send, thread replies, unread counts, read marker, edit/delete own only, reactions, pins, events', async () => {
     const a = await createUser({ name: 'A' });
     const b = await createUser({ name: 'B', custom_name: 'Bee' });
     const ch = await call<any>('createGroupChannel', { name: 'General', memberIds: [b.id, a.id], createdBy: a.id }, a);
     const events: ChatEvent[] = [];
     const off = subscribeChatEvents((e) => events.push(e));

     const m1 = await call<any>('sendMessage', { channelId: ch.id, userId: a.id, content: 'hello' }, a);
     const m2 = await call<any>('sendMessage', { channelId: ch.id, userId: b.id, content: 'hi' }, b);
     await call('sendMessage', { channelId: ch.id, userId: b.id, content: 'reply', parentId: m1.id }, b);
     assert.equal(m2.user.custom_name, 'Bee');
     assert.equal(events.filter((e) => e.type === 'message_created').length, 3);

     const msgs = await call<any[]>('getChannelMessages', { channelId: ch.id }, a);
     assert.deepEqual(msgs.map((m) => m.content), ['hello', 'hi']);
     assert.equal(msgs[0].reply_count, 1);
     assert.deepEqual((await call<any[]>('getThreadMessages', { parentId: m1.id }, a)).map((m) => m.content), ['reply']);

     let channels = await call<any[]>('getUserChannels', a.id, a);
     assert.equal(channels[0].unread_count, 1);
     assert.equal(channels[0].last_message.content, 'hi');
     assert.equal(channels[0].members.length, 2);
     await call('markChannelRead', { channelId: ch.id, userId: a.id }, a);
     channels = await call<any[]>('getUserChannels', a.id, a);
     assert.equal(channels[0].unread_count, 0);

     const edited = await call<any>('editMessage', { messageId: m1.id, content: 'hello!', channelId: ch.id }, a);
     assert.equal(edited.is_edited, true);
     await expectStatus(call('editMessage', { messageId: m1.id, content: 'x', channelId: ch.id }, b), 403);
     await expectStatus(call('deleteMessage', { messageId: m1.id, channelId: ch.id }, b), 403);
     await call('deleteMessage', { messageId: m2.id, channelId: ch.id }, b);
     const deleted = await getDb().chat_messages.findUnique({ where: { id: m2.id } });
     assert.equal(deleted?.is_deleted, true);
     assert.equal(deleted?.content, '');

     assert.deepEqual(await call('toggleReaction', { messageId: m1.id, userId: b.id, emoji: '+1', channelId: ch.id }, b), { added: true });
     assert.equal((await call<any[]>('getChannelMessages', { channelId: ch.id }, a))[0].reactions.length, 1);
     assert.deepEqual(await call('toggleReaction', { messageId: m1.id, userId: b.id, emoji: '+1', channelId: ch.id }, b), { added: false });

     const pinned = await call<any>('pinMessage', { messageId: m1.id, userId: b.id, channelId: ch.id }, b);
     assert.equal(pinned.pinned_by, b.id);
     assert.deepEqual((await call<any[]>('getPinnedMessages', ch.id, a)).map((m) => m.id), [m1.id]);
     await call('unpinMessage', { messageId: m1.id, channelId: ch.id }, a);
     assert.deepEqual(await call('getPinnedMessages', ch.id, a), []);
     off();
});

test('group membership: add, rename, admins remove others, members only themselves', async () => {
     const admin = await createUser();
     const m = await createUser();
     const newbie = await createUser();
     const ch = await call<any>('createGroupChannel', { name: 'G', memberIds: [m.id], createdBy: admin.id }, admin);
     const added = await call<any>('addChannelMember', { channelId: ch.id, userId: newbie.id, currentUserId: m.id }, m);
     assert.equal(added.user.id, newbie.id);
     assert.equal((await call<any[]>('getChannelMembers', ch.id, admin)).length, 3);
     assert.equal((await call<any>('renameChannel', { channelId: ch.id, name: 'G2', currentUserId: m.id }, m)).name, 'G2');
     await expectStatus(call('removeChannelMember', { channelId: ch.id, userId: newbie.id, currentUserId: m.id }, m), 403);
     await call('removeChannelMember', { channelId: ch.id, userId: newbie.id, currentUserId: admin.id }, admin);
     await call('removeChannelMember', { channelId: ch.id, userId: m.id, currentUserId: m.id }, m);
     assert.equal((await call<any[]>('getChannelMembers', ch.id, admin)).length, 1);
});
