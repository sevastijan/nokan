/**
 * Chat: channels (DM and group), messages with threads, reactions and pins.
 * Every call requires membership of the channel involved.
 *
 * @module server/rpc/procedures/chat
 */

import type { ChatChannel, ChatChannelMember, ChatMessage } from '@/app/store/endpoints/chatEndpoints';
import type { Db } from '@/server/db/client';
import type { CurrentUser } from '@/server/auth/current-user';
import { procedure } from '../procedure';
import { USER_CARD } from '../mappers';
import { badRequest, forbidden, notFound } from '../errors';
import { serialize } from '@/server/db/serialize';
import { assertSelf } from '@/server/auth/access';
import { sendPushSafely } from '@/server/services/push';
import { publishChatEvent } from '@/server/realtime/chatEvents';

const MESSAGE_INCLUDE = { user: { select: USER_CARD }, chat_reactions: true, chat_attachments: true, _count: { select: { replies: true } } } as const;
const MEMBER_INCLUDE = { users: { select: USER_CARD } } as const;

/**
 * Message row with relations to the UI shape.
 *
 * @param row - chat_messages row with optional user, reactions, attachments and reply count.
 * @returns ChatMessage.
 */
function toMessage(row: Record<string, any>): ChatMessage {
     const { user, chat_reactions, chat_attachments, _count, ...rest } = row;
     const msg = serialize<ChatMessage>('chat_messages', rest);
     if (user !== undefined) msg.user = user;
     if (chat_reactions !== undefined) msg.reactions = serialize('chat_reactions', chat_reactions);
     if (chat_attachments !== undefined) msg.attachments = serialize('chat_attachments', chat_attachments);
     if (_count !== undefined) msg.reply_count = _count.replies;
     return msg;
}

/**
 * Member row with user to the UI shape.
 *
 * @param row - chat_channel_members row with `users`.
 * @returns ChatChannelMember.
 */
function toMember(row: Record<string, any>): ChatChannelMember {
     const { users, ...rest } = row;
     return { ...serialize<ChatChannelMember>('chat_channel_members', rest), user: users };
}

/**
 * Throws unless the caller belongs to the channel.
 *
 * @param db - Prisma client.
 * @param user - Caller.
 * @param channelId - Channel.
 * @returns The caller's membership row.
 */
export async function assertMember(db: Db, user: CurrentUser, channelId: string) {
     const m = await db.chat_channel_members.findUnique({ where: { channel_id_user_id: { channel_id: channelId, user_id: user.id } } });
     if (!m) throw notFound('Channel not found');
     return m;
}

/**
 * Loads a message and checks channel membership.
 *
 * @param db - Prisma client.
 * @param user - Caller.
 * @param messageId - Message.
 * @returns The message row.
 */
async function loadMessage(db: Db, user: CurrentUser, messageId: string) {
     const msg = await db.chat_messages.findUnique({ where: { id: messageId } });
     if (!msg) throw notFound('Message not found');
     await assertMember(db, user, msg.channel_id);
     return msg;
}

export const chatProcedures = {
     /** Channels of the user with members, last top-level message and unread count, most recently active first. */
     getUserChannels: procedure<string, ChatChannel[]>(async ({ db, user }, userId) => {
          assertSelf(user, userId);
          const channels = await db.chat_channels.findMany({
               where: { chat_channel_members: { some: { user_id: userId } } },
               orderBy: { updated_at: 'desc' },
               include: { chat_channel_members: { include: MEMBER_INCLUDE } },
          });
          return Promise.all(
               channels.map(async ({ chat_channel_members, ...ch }) => {
                    const lastRead = chat_channel_members.find((m) => m.user_id === userId)?.last_read_at;
                    const [last, unread] = await Promise.all([
                         db.chat_messages.findFirst({ where: { channel_id: ch.id, parent_id: null }, orderBy: { created_at: 'desc' }, include: { user: { select: USER_CARD } } }),
                         lastRead ? db.chat_messages.count({ where: { channel_id: ch.id, parent_id: null, NOT: { user_id: userId }, created_at: { gt: lastRead } } }) : Promise.resolve(0),
                    ]);
                    return {
                         ...serialize<ChatChannel>('chat_channels', ch),
                         members: chat_channel_members.map(toMember),
                         last_message: last ? toMessage(last) : null,
                         unread_count: unread,
                    };
               }),
          );
     }),

     /** Top-level messages, oldest first, with reactions, attachments and reply counts. */
     getChannelMessages: procedure<{ channelId: string; limit?: number; before?: string }, ChatMessage[]>(async ({ db, user }, { channelId, limit = 50, before }) => {
          await assertMember(db, user, channelId);
          const rows = await db.chat_messages.findMany({
               where: { channel_id: channelId, parent_id: null, ...(before ? { created_at: { lt: new Date(before) } } : {}) },
               orderBy: { created_at: 'asc' },
               take: Math.min(Math.max(limit, 1), 200),
               include: MESSAGE_INCLUDE,
          });
          return rows.map(toMessage);
     }),

     getThreadMessages: procedure<{ parentId: string }, ChatMessage[]>(async ({ db, user }, { parentId }) => {
          await loadMessage(db, user, parentId);
          const rows = await db.chat_messages.findMany({
               where: { parent_id: parentId },
               orderBy: { created_at: 'asc' },
               include: { user: { select: USER_CARD }, chat_reactions: true, chat_attachments: true },
          });
          return rows.map(toMessage);
     }),

     getChannelMembers: procedure<string, ChatChannelMember[]>(async ({ db, user }, channelId) => {
          await assertMember(db, user, channelId);
          const rows = await db.chat_channel_members.findMany({ where: { channel_id: channelId }, include: MEMBER_INCLUDE });
          return rows.map(toMember);
     }),

     /** Returns the existing DM between the two users or creates one. */
     createDmChannel: procedure<{ currentUserId: string; otherUserId: string }, ChatChannel>(async ({ db, user }, { currentUserId, otherUserId }) => {
          assertSelf(user, currentUserId);
          const existing = await db.chat_channels.findFirst({
               where: { type: 'dm', AND: [{ chat_channel_members: { some: { user_id: currentUserId } } }, { chat_channel_members: { some: { user_id: otherUserId } } }] },
          });
          if (existing) return serialize<ChatChannel>('chat_channels', existing);
          const channel = await db.chat_channels.create({
               data: {
                    type: 'dm',
                    created_by: currentUserId,
                    chat_channel_members: {
                         create: [
                              { user_id: currentUserId, role: 'admin' },
                              { user_id: otherUserId, role: 'member' },
                         ],
                    },
               },
          });
          publishChatEvent({ type: 'channel_created', channelId: channel.id, userIds: [currentUserId, otherUserId] });
          return serialize<ChatChannel>('chat_channels', channel);
     }),

     createGroupChannel: procedure<{ name: string; description?: string; memberIds: string[]; createdBy: string }, ChatChannel>(async ({ db, user }, { name, description, memberIds, createdBy }) => {
          assertSelf(user, createdBy);
          const others = [...new Set(memberIds)].filter((id) => id !== createdBy);
          const channel = await db.chat_channels.create({
               data: {
                    name,
                    description,
                    type: 'group',
                    created_by: createdBy,
                    chat_channel_members: { create: [{ user_id: createdBy, role: 'admin' }, ...others.map((id) => ({ user_id: id, role: 'member' }))] },
               },
          });
          publishChatEvent({ type: 'channel_created', channelId: channel.id, userIds: [createdBy, ...others] });
          return serialize<ChatChannel>('chat_channels', channel);
     }),

     /** Posts a message, bumps the channel, marks it read for the sender and pushes to the others. */
     sendMessage: procedure<{ channelId: string; userId: string; content: string; parentId?: string }, ChatMessage>(async ({ db, user }, { channelId, userId, content, parentId }) => {
          assertSelf(user, userId);
          await assertMember(db, user, channelId);
          if (parentId) {
               const parent = await db.chat_messages.findUnique({ where: { id: parentId }, select: { channel_id: true } });
               if (parent?.channel_id !== channelId) throw badRequest('Parent message is in another channel');
          }
          const now = new Date();
          const [message] = await db.$transaction([
               db.chat_messages.create({ data: { channel_id: channelId, user_id: user.id, content, parent_id: parentId || null }, include: { user: { select: USER_CARD } } }),
               db.chat_channels.update({ where: { id: channelId }, data: { updated_at: now } }),
               db.chat_channel_members.update({ where: { channel_id_user_id: { channel_id: channelId, user_id: user.id } }, data: { last_read_at: now } }),
          ]);
          const dto = { ...toMessage(message), reactions: [], attachments: [], reply_count: 0 };
          publishChatEvent({ type: 'message_created', channelId, message: dto });

          const others = await db.chat_channel_members.findMany({ where: { channel_id: channelId, NOT: { user_id: user.id } }, select: { user_id: true } });
          const senderName = message.user?.custom_name || message.user?.name || 'Ktoś';
          const preview = content.length > 80 ? content.slice(0, 80) + '...' : content;
          for (const m of others) {
               void sendPushSafely(db, { userId: m.user_id, title: senderName, body: preview, url: `/chat?channel=${channelId}`, tag: `chat-${channelId}`, type: 'chat' });
          }
          return dto;
     }),

     editMessage: procedure<{ messageId: string; content: string; channelId: string; parentId?: string | null }, ChatMessage>(async ({ db, user }, { messageId, content }) => {
          const msg = await loadMessage(db, user, messageId);
          if (msg.user_id !== user.id) throw forbidden('Only the author can edit a message');
          const row = await db.chat_messages.update({ where: { id: messageId }, data: { content, is_edited: true, updated_at: new Date() }, include: { user: { select: USER_CARD } } });
          const dto = toMessage(row);
          publishChatEvent({ type: 'message_updated', channelId: msg.channel_id, message: dto });
          return dto;
     }),

     /** Soft delete: content cleared, flag set. */
     deleteMessage: procedure<{ messageId: string; channelId: string; parentId?: string | null }, { messageId: string }>(async ({ db, user }, { messageId }) => {
          const msg = await loadMessage(db, user, messageId);
          if (msg.user_id !== user.id) throw forbidden('Only the author can delete a message');
          const row = await db.chat_messages.update({ where: { id: messageId }, data: { content: '', is_deleted: true, updated_at: new Date() } });
          publishChatEvent({ type: 'message_updated', channelId: msg.channel_id, message: toMessage(row) });
          return { messageId };
     }),

     toggleReaction: procedure<{ messageId: string; userId: string; emoji: string; channelId: string; parentId?: string | null }, { added: boolean }>(async ({ db, user }, { messageId, userId, emoji }) => {
          assertSelf(user, userId);
          const msg = await loadMessage(db, user, messageId);
          const removed = await db.chat_reactions.deleteMany({ where: { message_id: messageId, user_id: user.id, emoji } });
          if (removed.count === 0) await db.chat_reactions.create({ data: { message_id: messageId, user_id: user.id, emoji } });
          publishChatEvent({ type: 'reactions_changed', channelId: msg.channel_id, messageId });
          return { added: removed.count === 0 };
     }),

     markChannelRead: procedure<{ channelId: string; userId: string }, { success: boolean }>(async ({ db, user }, { channelId, userId }) => {
          assertSelf(user, userId);
          await assertMember(db, user, channelId);
          await db.chat_channel_members.update({ where: { channel_id_user_id: { channel_id: channelId, user_id: user.id } }, data: { last_read_at: new Date() } });
          return { success: true };
     }),

     addChannelMember: procedure<{ channelId: string; userId: string; currentUserId: string }, ChatChannelMember>(async ({ db, user }, { channelId, userId }) => {
          await assertMember(db, user, channelId);
          const channel = await db.chat_channels.findUnique({ where: { id: channelId }, select: { type: true } });
          if (channel?.type === 'dm') throw badRequest('Cannot add members to a direct message');
          const row = await db.chat_channel_members.create({ data: { channel_id: channelId, user_id: userId, role: 'member' }, include: MEMBER_INCLUDE });
          publishChatEvent({ type: 'members_changed', channelId, userIds: [userId] });
          return toMember(row);
     }),

     /** Removes a member: channel admins may remove anyone, others only themselves. */
     removeChannelMember: procedure<{ channelId: string; userId: string; currentUserId: string }, { userId: string }>(async ({ db, user }, { channelId, userId }) => {
          const me = await assertMember(db, user, channelId);
          if (userId !== user.id && me.role !== 'admin') throw forbidden('Only a channel admin can remove other members');
          await db.chat_channel_members.deleteMany({ where: { channel_id: channelId, user_id: userId } });
          publishChatEvent({ type: 'members_changed', channelId, userIds: [userId] });
          return { userId };
     }),

     renameChannel: procedure<{ channelId: string; name: string; currentUserId: string }, ChatChannel>(async ({ db, user }, { channelId, name }) => {
          await assertMember(db, user, channelId);
          const row = await db.chat_channels.update({ where: { id: channelId }, data: { name, updated_at: new Date() } });
          publishChatEvent({ type: 'channel_updated', channelId });
          return serialize<ChatChannel>('chat_channels', row);
     }),

     pinMessage: procedure<{ messageId: string; userId: string; channelId: string }, ChatMessage>(async ({ db, user }, { messageId }) => {
          const msg = await loadMessage(db, user, messageId);
          const row = await db.chat_messages.update({ where: { id: messageId }, data: { is_pinned: true, pinned_by: user.id, pinned_at: new Date() }, include: { user: { select: USER_CARD } } });
          const dto = toMessage(row);
          publishChatEvent({ type: 'message_updated', channelId: msg.channel_id, message: dto });
          return dto;
     }),

     unpinMessage: procedure<{ messageId: string; channelId: string }, ChatMessage>(async ({ db, user }, { messageId }) => {
          const msg = await loadMessage(db, user, messageId);
          const row = await db.chat_messages.update({ where: { id: messageId }, data: { is_pinned: false, pinned_by: null, pinned_at: null }, include: { user: { select: USER_CARD } } });
          const dto = toMessage(row);
          publishChatEvent({ type: 'message_updated', channelId: msg.channel_id, message: dto });
          return dto;
     }),

     /** Pinned messages, most recently pinned first. */
     getPinnedMessages: procedure<string, ChatMessage[]>(async ({ db, user }, channelId) => {
          await assertMember(db, user, channelId);
          const rows = await db.chat_messages.findMany({ where: { channel_id: channelId, is_pinned: true }, orderBy: { pinned_at: 'desc' }, include: { user: { select: USER_CARD } } });
          return rows.map(toMessage);
     }),
};
