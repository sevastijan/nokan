import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatChannel } from '@/app/store/endpoints/chatEndpoints';
import { awaitsReply, channelPreview, channelTitle, chatTime, groupChannels } from '@/lib/chat';

const ME = 'me';
/** Builds a conversation with only the fields the rules read. */
const channel = (id: string, over: Record<string, unknown> = {}) =>
     ({ id, type: 'dm', name: null, created_at: '2026-12-01T08:00:00Z', unread_count: 0, members: [{ user_id: ME, user: { name: 'Seb' } }, { user_id: 'm', user: { name: 'Martin' } }], last_message: null, ...over }) as unknown as ChatChannel;
const message = (user_id: string, created_at: string, content = 'Cześć') => ({ user_id, created_at, content, is_deleted: false, user: { name: 'Martin' } });

test('a private conversation waits until the user writes last', () => {
     assert.equal(awaitsReply(channel('a', { last_message: message('m', '2026-12-30T10:00:00Z') }), ME), true);
     assert.equal(awaitsReply(channel('a', { last_message: message(ME, '2026-12-30T10:00:00Z') }), ME), false);
     assert.equal(awaitsReply(channel('a'), ME), false);
});

test('a channel waits only while something is unread', () => {
     const last_message = message('m', '2026-12-30T10:00:00Z');
     assert.equal(awaitsReply(channel('a', { type: 'group', last_message }), ME), false);
     assert.equal(awaitsReply(channel('a', { type: 'group', last_message, unread_count: 2 }), ME), true);
});

test('groups are sorted by the last message, newest first', () => {
     const old = channel('old', { last_message: message('m', '2026-12-28T10:00:00Z') });
     const fresh = channel('fresh', { last_message: message('m', '2026-12-30T10:00:00Z') });
     const mine = channel('mine', { last_message: message(ME, '2026-12-30T11:00:00Z') });
     const { waiting, rest } = groupChannels([old, mine, fresh], ME);
     assert.deepEqual([waiting.map((c) => c.id), rest.map((c) => c.id)], [['fresh', 'old'], ['mine']]);
});

test('titles and previews name people', () => {
     assert.equal(channelTitle(channel('a'), ME), 'Martin');
     assert.equal(channelTitle(channel('a', { type: 'group', name: 'Bloomity' }), ME), 'Bloomity');
     assert.equal(channelPreview(channel('a', { type: 'group', last_message: message('m', '', 'Nowa\nwersja') }), ME), 'Martin: Nowa wersja');
     assert.equal(channelPreview(channel('a', { last_message: message(ME, '', 'Ok') }), ME), 'Ty: Ok');
});

test('time gets shorter with age', () => {
     const now = new Date(2026, 11, 30, 15, 0);
     assert.equal(chatTime(new Date(2026, 11, 30, 9, 5).toISOString(), now), '09:05');
     assert.equal(chatTime(new Date(2026, 11, 29, 23, 0).toISOString(), now), 'wczoraj');
     assert.equal(chatTime(new Date(2026, 11, 28, 9, 0).toISOString(), now), 'pon');
});
