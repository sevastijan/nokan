import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import type { RootState } from '../index';

interface ChatUiState {
	selectedChannelId: string | null;
	threadParentId: string | null;
	onlineUserIds: string[];
}

const initialState: ChatUiState = {
	selectedChannelId: null,
	threadParentId: null,
	onlineUserIds: [],
};

const chatUiSlice = createSlice({
	name: 'chatUi',
	initialState,
	reducers: {
		selectChannel(state, action: PayloadAction<string | null>) {
			state.selectedChannelId = action.payload;
			state.threadParentId = null;
		},
		openThread(state, action: PayloadAction<string>) {
			state.threadParentId = action.payload;
		},
		closeThread(state) {
			state.threadParentId = null;
		},
		setOnlineUserIds(state, action: PayloadAction<string[]>) {
			state.onlineUserIds = action.payload;
		},
	},
});

export const {
	selectChannel,
	openThread,
	closeThread,
	setOnlineUserIds,
} = chatUiSlice.actions;

// Selectors
export const selectSelectedChannelId = (state: RootState) => state.chatUi.selectedChannelId;
export const selectThreadParentId = (state: RootState) => state.chatUi.threadParentId;

export const selectOnlineUserIds = (state: RootState) => state.chatUi.onlineUserIds;

export default chatUiSlice.reducer;
