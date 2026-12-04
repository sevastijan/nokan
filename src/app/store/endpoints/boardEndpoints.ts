import { rpc } from '../rpcBaseQuery';
import { EndpointBuilder, BaseQueryFn } from '@reduxjs/toolkit/query';
import { Board, User } from '@/app/types/globalTypes';

export interface BoardWithCounts extends Board {
     _count: {
          tasks: number;
          teamMembers: number;
          completedTasks?: number;
     };
}

type ApiError = {
     message?: string;
     details?: string;
     hint?: string;
     code?: string;
};

const getErrorMessage = (err: unknown): string => {
     if (!err) return 'Nieznany błąd';

     if (typeof err === 'string') return err;

     if (err && typeof err === 'object') {
          const e = err as ApiError;
          if (e.message && typeof e.message === 'string') return e.message;
          if (e.details && typeof e.details === 'string') return e.details;
          if (e.hint && typeof e.hint === 'string') return e.hint;
          if (e.code && typeof e.code === 'string') return `Kod błędu: ${e.code}`;
          return JSON.stringify(err);
     }

     return 'Nieznany błąd';
};

export const boardEndpoints = (builder: EndpointBuilder<BaseQueryFn, string, string>) => ({
     addBoard: builder.mutation<Board, { title: string; user_id: string; memberIds?: string[] }>({
          query: (args) => rpc('addBoard', args),
          invalidatesTags: () => [{ type: 'Board', id: 'LIST' }],
     }),

     getBoard: builder.query<Board, string>({
          query: (args) => rpc('getBoard', args),
          providesTags: (result, _error, boardId) =>
               result
                    ? [
                           { type: 'Board', id: boardId },
                           ...result.columns.map((c) => ({
                                type: 'Column' as const,
                                id: c.id,
                           })),
                      ]
                    : [{ type: 'Board', id: boardId }],
     }),

     getMyBoards: builder.query<BoardWithCounts[], string>({
          query: (args) => rpc('getMyBoards', args),
          providesTags: (result) => (result ? result.map((b) => ({ type: 'Board' as const, id: b.id })) : []),
     }),

     removeBoard: builder.mutation<{ id: string }, { boardId: string }>({
          query: (args) => rpc('removeBoard', args),
          invalidatesTags: (_result, _error, { boardId }) => [
               { type: 'Board', id: boardId },
               { type: 'Board', id: 'LIST' },
          ],
     }),

     updateBoardTitle: builder.mutation<{ id: string; title: string }, { boardId: string; title: string }>({
          query: (args) => rpc('updateBoardTitle', args),
          invalidatesTags: (_result, _error, { boardId }) => [{ type: 'Board', id: boardId }],
     }),

     /** Changes the board key used in task keys (owner only). */
     updateBoardKey: builder.mutation<{ id: string; key: string }, { boardId: string; key: string }>({
          query: (args) => rpc('updateBoardKey', args),
          invalidatesTags: (_result, _error, { boardId }) => [{ type: 'Board', id: boardId }],
     }),

     addMemberToBoard: builder.mutation<{ success: boolean }, { boardId: string; userId: string }>({
          query: (args) => rpc('addMemberToBoard', args),
          invalidatesTags: (_result, _error, { boardId }) => [{ type: 'Board', id: boardId }],
     }),

     getBoardMembers: builder.query<User[], string>({
          query: (args) => rpc('getBoardMembers', args),
          providesTags: (result) =>
               result ? [...result.map((u) => ({ type: 'BoardMember' as const, id: u.id })), { type: 'BoardMember' as const, id: 'LIST' }] : [{ type: 'BoardMember' as const, id: 'LIST' }],
     }),

     removeMemberFromBoard: builder.mutation<{ success: boolean }, { boardId: string; userId: string }>({
          query: (args) => rpc('removeMemberFromBoard', args),
          invalidatesTags: (_result, _error, { boardId }) => [
               { type: 'Board', id: boardId },
               { type: 'BoardMember', id: 'LIST' },
          ],
     }),

     getAllBoards: builder.query<BoardWithCounts[], void>({
          query: () => rpc('getAllBoards', undefined),
          providesTags: (result) => (result ? [{ type: 'Board', id: 'LIST' }, ...result.map(({ id }) => ({ type: 'Board' as const, id }))] : [{ type: 'Board', id: 'LIST' }]),
     }),

     getFavoriteBoards: builder.query<BoardWithCounts[], string>({
          query: (args) => rpc('getFavoriteBoards', args),
          providesTags: [{ type: 'Board', id: 'FAVORITES' }],
     }),

     reorderFavoriteBoards: builder.mutation<{ success: boolean }, { userId: string; boardIds: string[] }>({
          query: (args) => rpc('reorderFavoriteBoards', args),
          invalidatesTags: [{ type: 'Board', id: 'FAVORITES' }],
     }),

     toggleBoardFavorite: builder.mutation<{ isFavorite: boolean }, { boardId: string; userId: string }>({
          query: (args) => rpc('toggleBoardFavorite', args),
          invalidatesTags: [{ type: 'Board', id: 'FAVORITES' }],
     }),

     getBoardAvatars: builder.query<Record<string, string>, string[]>({
          async queryFn(boardIds) {
               try {
                    const result: Record<string, string> = {};
                    if (boardIds.length === 0) return { data: result };

                    const res = await fetch('/api/board-avatars', {
                         method: 'POST',
                         headers: { 'Content-Type': 'application/json' },
                         body: JSON.stringify({ boardIds }),
                    });
                    if (res.ok) {
                         const data = await res.json();
                         return { data: data.avatars || {} };
                    }
                    return { data: result };
               } catch (err) {
                    return { error: { status: 'CUSTOM_ERROR', error: getErrorMessage(err) } };
               }
          },
          providesTags: [{ type: 'Board', id: 'AVATARS' }],
     }),

     getBoardNotes: builder.query<{ id: string; board_id: string; content: { html: string }; created_at: string; updated_at: string } | null, string>({
          query: (args) => rpc('getBoardNotes', args),
          providesTags: (_result, _error, boardId) => [{ type: 'BoardNotes', id: boardId }],
     }),

     saveBoardNotes: builder.mutation<{ success: boolean }, { boardId: string; content: { html: string } }>({
          query: (args) => rpc('saveBoardNotes', args),
          invalidatesTags: (_result, _error, { boardId }) => [{ type: 'BoardNotes', id: boardId }],
     }),

     // ─── Board Order ──────────────────────────────────────────
     getBoardOrder: builder.query<string[], string>({
          query: (args) => rpc('getBoardOrder', args),
          providesTags: (_r, _e, userId) => [{ type: 'BoardOrder' as const, id: userId }],
     }),

     saveBoardOrder: builder.mutation<void, { userId: string; boardIds: string[] }>({
          query: (args) => rpc('saveBoardOrder', args),
          invalidatesTags: (_r, _e, { userId }) => [{ type: 'BoardOrder' as const, id: userId }],
     }),
});
