import { createApi } from '@reduxjs/toolkit/query/react';
import { rpc, rpcBaseQuery } from '../rpcBaseQuery';
import type { Board, Column, User } from '@/app/types/globalTypes';

export interface CalendarTask {
     id: string;
     title: string | null;
     description?: string | null;
     column_id: string | null;
     board_id: string | null;
     user_id?: string | null;
     priority?: string | null;
     start_date?: string | null;
     end_date?: string | null;
     due_date?: string | null;
     completed?: boolean;
     status?: string | null;
     status_id?: string | null;
     type?: 'task' | 'story' | 'bug';
     parent_id?: string | null;
     assignee?: User | null;
     board_title?: string | null;
     priority_label?: string | null;
     priority_color?: string | null;
}

export const calendarApi = createApi({
     reducerPath: 'calendarApi',
     baseQuery: rpcBaseQuery,
     tagTypes: ['UserBoards', 'CalendarTasks', 'TeamMembers', 'BoardColumns'],
     endpoints: (builder) => ({
          getUserBoards: builder.query<Board[], string>({
               query: (userId) => rpc('calendarGetUserBoards', userId),
               providesTags: (result) =>
                    result ? [...result.map(({ id }) => ({ type: 'UserBoards' as const, id })), { type: 'UserBoards' as const, id: 'LIST' }] : [{ type: 'UserBoards' as const, id: 'LIST' }],
          }),

          getColumnsByBoardId: builder.query<Column[], string>({
               query: (boardId) => rpc('calendarGetColumnsByBoardId', boardId),
               providesTags: (result, _error, boardId) =>
                    result
                         ? [...result.map((col) => ({ type: 'BoardColumns' as const, id: col.id })), { type: 'BoardColumns' as const, id: boardId }]
                         : [{ type: 'BoardColumns' as const, id: boardId }],
          }),

          getTasksByBoardsAndDate: builder.query<CalendarTask[], { boardIds: string[]; start: string; end: string }>({
               query: (args) => rpc('calendarGetTasksByBoardsAndDate', args),
               providesTags: (result) =>
                    result ? [...result.map(({ id }) => ({ type: 'CalendarTasks' as const, id })), { type: 'CalendarTasks' as const, id: 'LIST' }] : [{ type: 'CalendarTasks' as const, id: 'LIST' }],
          }),

          getTeamMembersByBoardId: builder.query<User[], string>({
               query: (boardId) => rpc('calendarGetTeamMembersByBoardId', boardId),
               providesTags: (result) => (result ? result.map(({ id }) => ({ type: 'TeamMembers' as const, id })) : []),
          }),
     }),
});

export const { useGetUserBoardsQuery, useGetColumnsByBoardIdQuery, useGetTasksByBoardsAndDateQuery, useGetTeamMembersByBoardIdQuery } = calendarApi;
