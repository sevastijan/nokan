'use client';

import { useEffect } from 'react';
import { useDispatch } from 'react-redux';
import { subscribeRealtime } from '@/app/lib/realtime/client';
import { setOnlineUserIds } from '@/app/store/slices/chatUiSlice';
import type { AppDispatch } from '@/app/store';

/**
 * Online/offline status of all users, from the realtime stream's presence events.
 * Being connected to the stream is what makes the current user online.
 * Dispatches to Redux so any component can read via selector.
 *
 * @param currentUserId - Signed-in user, or null when signed out
 */
export function usePresence(currentUserId: string | null) {
	const dispatch = useDispatch<AppDispatch>();

	useEffect(() => {
		if (!currentUserId) return;
		return subscribeRealtime((event) => {
			if (event.type === 'presence') dispatch(setOnlineUserIds(event.userIds));
		});
	}, [currentUserId, dispatch]);
}
