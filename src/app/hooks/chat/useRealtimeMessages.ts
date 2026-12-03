'use client';

import { useEffect, useRef, useCallback } from 'react';
import { useDispatch } from 'react-redux';
import { subscribeRealtime } from '@/app/lib/realtime/client';
import { apiSlice } from '@/app/store/apiSlice';
import type { AppDispatch } from '@/app/store';

/** Coalesces bursts of events into one refetch. */
const INVALIDATE_DEBOUNCE_MS = 100;

/**
 * Live updates of one channel or thread: any message or reaction change in it
 * (announced by the database, so no client has to broadcast) invalidates the
 * RTK cache to trigger a refetch.
 *
 * @param channelId - Channel id, or "thread:<parentId>", or null
 * @param currentUserId - Signed-in user (own inserts are already in cache)
 * @returns Broadcast functions kept for API compatibility; they are no-ops
 *          because the server announces every change itself
 */
export function useRealtimeMessages(channelId: string | null, currentUserId: string) {
	const dispatch = useDispatch<AppDispatch>();
	const timerRef = useRef<NodeJS.Timeout | null>(null);

	useEffect(() => {
		if (!channelId) return;

		const isThread = channelId.startsWith('thread:');
		const dbId = isThread ? channelId.slice('thread:'.length) : channelId;
		const cacheTag = isThread ? `thread-${dbId}` : channelId;

		const invalidate = () => {
			if (timerRef.current) return;
			timerRef.current = setTimeout(() => {
				dispatch(apiSlice.util.invalidateTags([{ type: 'ChatMessages', id: cacheTag }]));
				dispatch(apiSlice.util.invalidateTags([{ type: 'ChatChannelList', id: currentUserId }]));
				timerRef.current = null;
			}, INVALIDATE_DEBOUNCE_MS);
		};

		const unsubscribe = subscribeRealtime((event) => {
			if (event.type === 'chat_message') {
				const inScope = isThread ? event.parentId === dbId || event.id === dbId : event.channelId === dbId;
				if (!inScope) return;
				if (event.op === 'INSERT' && event.userId === currentUserId) return;
				invalidate();
			} else if (event.type === 'chat_reaction') {
				const inScope = isThread ? event.parentId === dbId || event.messageId === dbId : event.channelId === dbId;
				if (inScope && event.userId !== currentUserId) invalidate();
			}
		});

		return () => {
			unsubscribe();
			if (timerRef.current) {
				clearTimeout(timerRef.current);
				timerRef.current = null;
			}
		};
	}, [channelId, currentUserId, dispatch]);

	/** No-op: the server announces new messages. */
	const broadcastNewMessage = useCallback(() => {}, []);
	/** No-op: the server announces edits and deletions. */
	const broadcastMessageUpdate = useCallback(() => {}, []);
	/** No-op: the server announces reaction changes. */
	const broadcastReactionUpdate = useCallback(() => {}, []);

	return { broadcastNewMessage, broadcastMessageUpdate, broadcastReactionUpdate };
}
