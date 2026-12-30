'use client';

import { useCallback, ReactNode } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import {
	selectSelectedChannelId,
	selectThreadParentId,
	selectOnlineUserIds,
	selectChannel as selectChannelAction,
	openThread as openThreadAction,
	closeThread as closeThreadAction,
} from '@/app/store/slices/chatUiSlice';
import type { AppDispatch } from '@/app/store/index';

export function useChat() {
	const dispatch = useDispatch<AppDispatch>();
	const selectedChannelId = useSelector(selectSelectedChannelId);
	const threadParentId = useSelector(selectThreadParentId);
	const onlineUserIds = useSelector(selectOnlineUserIds);

	const selectChannel = useCallback(
		(channelId: string | null) => dispatch(selectChannelAction(channelId)),
		[dispatch]
	);

	const openThread = useCallback(
		(parentId: string) => dispatch(openThreadAction(parentId)),
		[dispatch]
	);

	const closeThread = useCallback(() => dispatch(closeThreadAction()), [dispatch]);

	return {
		selectedChannelId,
		threadParentId,
		onlineUserIds,
		selectChannel,
		openThread,
		closeThread,
	};
}

/** ChatProvider is now a passthrough — Redux store handles state */
export function ChatProvider({ children }: { children: ReactNode }) {
	return <>{children}</>;
}
