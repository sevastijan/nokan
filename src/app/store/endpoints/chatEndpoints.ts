import { rpc } from '../rpcBaseQuery';
import { EndpointBuilder, BaseQueryFn } from '@reduxjs/toolkit/query';

// === Types ===

export interface ChatChannel {
	id: string;
	name: string | null;
	type: 'dm' | 'group';
	description: string | null;
	created_by: string;
	avatar_url: string | null;
	created_at: string;
	updated_at: string;
	last_message?: ChatMessage | null;
	unread_count?: number;
	members?: ChatChannelMember[];
}

export interface ChatChannelMember {
	id: string;
	channel_id: string;
	user_id: string;
	role: 'admin' | 'member';
	last_read_at: string;
	muted: boolean;
	joined_at: string;
	user?: {
		id: string;
		name: string | null;
		email: string;
		image: string | null;
		custom_name: string | null;
		custom_image: string | null;
	};
}

export interface ChatMessage {
	id: string;
	channel_id: string;
	user_id: string;
	content: string;
	parent_id: string | null;
	is_edited: boolean;
	is_deleted: boolean;
	is_pinned: boolean;
	pinned_by: string | null;
	pinned_at: string | null;
	created_at: string;
	updated_at: string;
	user?: {
		id: string;
		name: string | null;
		email: string;
		image: string | null;
		custom_name: string | null;
		custom_image: string | null;
	};
	reactions?: ChatReaction[];
	attachments?: ChatAttachment[];
	reply_count?: number;
}

export interface ChatReaction {
	id: string;
	message_id: string;
	user_id: string;
	emoji: string;
	created_at: string;
}

export interface ChatAttachment {
	id: string;
	message_id: string;
	file_name: string;
	file_path: string;
	file_size: number;
	mime_type: string;
	uploaded_by: string;
	created_at: string;
}

// === Endpoints ===

export const chatEndpoints = (builder: EndpointBuilder<BaseQueryFn, string, string>) => ({
	// ─── Queries ───

	getUserChannels: builder.query<ChatChannel[], string>({
		query: (args) => rpc('getUserChannels', args),
		providesTags: (_result, _error, userId) => [{ type: 'ChatChannelList' as const, id: userId }],
	}),

	getChannelMessages: builder.query<
		ChatMessage[],
		{ channelId: string; limit?: number; before?: string }
	>({
		query: (args) => rpc('getChannelMessages', args),
		providesTags: (_result, _error, { channelId }) => [{ type: 'ChatMessages' as const, id: channelId }],
	}),

	getThreadMessages: builder.query<ChatMessage[], { parentId: string }>({
		query: (args) => rpc('getThreadMessages', args),
		providesTags: (_result, _error, { parentId }) => [{ type: 'ChatMessages' as const, id: `thread-${parentId}` }],
	}),

	getChannelMembers: builder.query<ChatChannelMember[], string>({
		query: (args) => rpc('getChannelMembers', args),
		providesTags: (_result, _error, channelId) => [{ type: 'ChatMembers' as const, id: channelId }],
	}),

	// ─── Mutations ───

	createDmChannel: builder.mutation<
		ChatChannel,
		{ currentUserId: string; otherUserId: string }
	>({
		query: (args) => rpc('createDmChannel', args),
		invalidatesTags: (_result, _error, { currentUserId }) => [
			{ type: 'ChatChannelList' as const, id: currentUserId },
		],
	}),

	createGroupChannel: builder.mutation<
		ChatChannel,
		{ name: string; description?: string; memberIds: string[]; createdBy: string }
	>({
		query: (args) => rpc('createGroupChannel', args),
		invalidatesTags: (_result, _error, { createdBy }) => [
			{ type: 'ChatChannelList' as const, id: createdBy },
		],
	}),

	sendMessage: builder.mutation<
		ChatMessage,
		{ channelId: string; userId: string; content: string; parentId?: string }
	>({
		query: (args) => rpc('sendMessage', args),
		invalidatesTags: (_result, _error, { channelId, parentId, userId }) => {
			const tags: Array<{ type: string; id: string }> = [
				{ type: 'ChatChannelList', id: userId },
			];
			if (parentId) {
				tags.push({ type: 'ChatMessages', id: `thread-${parentId}` });
			} else {
				tags.push({ type: 'ChatMessages', id: channelId });
			}
			return tags;
		},
	}),

	editMessage: builder.mutation<
		ChatMessage,
		{ messageId: string; content: string; channelId: string; parentId?: string | null }
	>({
		query: (args) => rpc('editMessage', args),
		invalidatesTags: (_result, _error, { channelId, parentId }) => {
			if (parentId) {
				return [{ type: 'ChatMessages' as const, id: `thread-${parentId}` }];
			}
			return [{ type: 'ChatMessages' as const, id: channelId }];
		},
	}),

	deleteMessage: builder.mutation<
		{ messageId: string },
		{ messageId: string; channelId: string; parentId?: string | null }
	>({
		query: (args) => rpc('deleteMessage', args),
		invalidatesTags: (_result, _error, { channelId, parentId }) => {
			if (parentId) {
				return [{ type: 'ChatMessages' as const, id: `thread-${parentId}` }];
			}
			return [{ type: 'ChatMessages' as const, id: channelId }];
		},
	}),

	toggleReaction: builder.mutation<
		{ added: boolean },
		{ messageId: string; userId: string; emoji: string; channelId: string; parentId?: string | null }
	>({
		query: (args) => rpc('toggleReaction', args),
		invalidatesTags: (_result, _error, { channelId, parentId }) => {
			if (parentId) {
				return [{ type: 'ChatMessages' as const, id: `thread-${parentId}` }];
			}
			return [{ type: 'ChatMessages' as const, id: channelId }];
		},
	}),

	markChannelRead: builder.mutation<{ success: boolean }, { channelId: string; userId: string }>({
		query: (args) => rpc('markChannelRead', args),
		invalidatesTags: (_result, _error, { userId }) => [
			{ type: 'ChatChannelList' as const, id: userId },
		],
	}),

	addChannelMember: builder.mutation<
		ChatChannelMember,
		{ channelId: string; userId: string; currentUserId: string }
	>({
		query: (args) => rpc('addChannelMember', args),
		invalidatesTags: (_result, _error, { channelId, currentUserId }) => [
			{ type: 'ChatMembers' as const, id: channelId },
			{ type: 'ChatChannelList' as const, id: currentUserId },
		],
	}),

	removeChannelMember: builder.mutation<
		{ userId: string },
		{ channelId: string; userId: string; currentUserId: string }
	>({
		query: (args) => rpc('removeChannelMember', args),
		invalidatesTags: (_result, _error, { channelId, currentUserId }) => [
			{ type: 'ChatMembers' as const, id: channelId },
			{ type: 'ChatChannelList' as const, id: currentUserId },
		],
	}),

	// ─── Management Endpoints ───

	renameChannel: builder.mutation<
		ChatChannel,
		{ channelId: string; name: string; currentUserId: string }
	>({
		query: (args) => rpc('renameChannel', args),
		invalidatesTags: (_result, _error, { currentUserId }) => [
			{ type: 'ChatChannelList' as const, id: currentUserId },
		],
	}),

	pinMessage: builder.mutation<
		ChatMessage,
		{ messageId: string; userId: string; channelId: string }
	>({
		query: (args) => rpc('pinMessage', args),
		invalidatesTags: (_result, _error, { channelId }) => [
			{ type: 'ChatMessages' as const, id: channelId },
			{ type: 'ChatMessages' as const, id: `pinned-${channelId}` },
		],
	}),

	unpinMessage: builder.mutation<
		ChatMessage,
		{ messageId: string; channelId: string }
	>({
		query: (args) => rpc('unpinMessage', args),
		invalidatesTags: (_result, _error, { channelId }) => [
			{ type: 'ChatMessages' as const, id: channelId },
			{ type: 'ChatMessages' as const, id: `pinned-${channelId}` },
		],
	}),

	getPinnedMessages: builder.query<ChatMessage[], string>({
		query: (args) => rpc('getPinnedMessages', args),
		providesTags: (_result, _error, channelId) => [{ type: 'ChatMessages' as const, id: `pinned-${channelId}` }],
	}),
});
