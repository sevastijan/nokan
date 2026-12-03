'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { subscribeRealtime, sendTypingSignal } from '@/app/lib/realtime/client';

interface TypingUser {
	userId: string;
	userName: string;
}

/** How long a typing user stays shown without a new signal. */
const TYPING_TTL_MS = 3000;
/** Minimum gap between two signals sent by this client. */
const SEND_INTERVAL_MS = 1000;

/**
 * Typing indicators of a channel or thread.
 * Signals are throttled when sending and expire after 3 s when receiving.
 *
 * @param channelId - Channel id, or "thread:<parentId>"
 * @param currentUserId - Signed-in user (own signals are ignored)
 * @returns Users typing now and a function to announce own typing
 */
export function useTypingIndicator(channelId: string, currentUserId: string) {
	const [typingUsers, setTypingUsers] = useState<TypingUser[]>([]);
	const timeoutsRef = useRef<Map<string, NodeJS.Timeout>>(new Map());
	const lastSentRef = useRef<number>(0);

	useEffect(() => {
		if (!channelId || !currentUserId) return;
		const timeouts = timeoutsRef.current;

		const unsubscribe = subscribeRealtime((event) => {
			if (event.type !== 'typing' || event.channelId !== channelId || event.userId === currentUserId) return;
			const { userId, name: userName } = event;

			setTypingUsers((prev) => (prev.some((u) => u.userId === userId) ? prev : [...prev, { userId, userName }]));

			const existing = timeouts.get(userId);
			if (existing) clearTimeout(existing);
			timeouts.set(
				userId,
				setTimeout(() => {
					setTypingUsers((prev) => prev.filter((u) => u.userId !== userId));
					timeouts.delete(userId);
				}, TYPING_TTL_MS)
			);
		});

		return () => {
			unsubscribe();
			timeouts.forEach((t) => clearTimeout(t));
			timeouts.clear();
			setTypingUsers([]);
		};
	}, [channelId, currentUserId]);

	const sendTyping = useCallback(
		(userName: string) => {
			const now = Date.now();
			if (!channelId || now - lastSentRef.current < SEND_INTERVAL_MS) return;
			lastSentRef.current = now;
			sendTypingSignal(channelId, userName);
		},
		[channelId]
	);

	return { typingUsers, sendTyping };
}
