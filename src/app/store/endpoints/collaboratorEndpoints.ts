import { rpc } from '../rpcBaseQuery';
import { EndpointBuilder, BaseQueryFn } from '@reduxjs/toolkit/query';
import { User } from '@/app/types/globalTypes';

export const collaboratorEndpoints = (builder: EndpointBuilder<BaseQueryFn, string, string>) => ({
     getTaskCollaborators: builder.query<User[], string>({
          query: (args) => rpc('getTaskCollaborators', args),
          providesTags: (_result, _error, taskId) => [{ type: 'TaskCollaborators' as const, id: taskId }],
     }),

     addTaskCollaborator: builder.mutation<{ taskId: string; userId: string }, { taskId: string; userId: string }>({
          query: (args) => rpc('addTaskCollaborator', args),
          invalidatesTags: (_result, _error, { taskId }) => [
               { type: 'TaskCollaborators' as const, id: taskId },
               { type: 'Task', id: taskId },
          ],
     }),

     removeTaskCollaborator: builder.mutation<{ taskId: string; userId: string }, { taskId: string; userId: string }>({
          query: (args) => rpc('removeTaskCollaborator', args),
          invalidatesTags: (_result, _error, { taskId }) => [
               { type: 'TaskCollaborators' as const, id: taskId },
               { type: 'Task', id: taskId },
          ],
     }),

     updateTaskCollaborators: builder.mutation<{ taskId: string; collaboratorIds: string[]; boardId?: string }, { taskId: string; collaboratorIds: string[]; boardId?: string }>({
          query: (args) => rpc('updateTaskCollaborators', args),
          invalidatesTags: (_result, _error, { taskId, boardId }) => {
               const tags: Array<{ type: string; id: string }> = [
                    { type: 'TaskCollaborators', id: taskId },
                    { type: 'Task', id: taskId },
               ];
               if (boardId) {
                    tags.push({ type: 'Board', id: boardId });
               }
               return tags;
          },
     }),
});
