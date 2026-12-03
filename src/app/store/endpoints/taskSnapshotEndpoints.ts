import { rpc } from '../rpcBaseQuery';
import { EndpointBuilder, BaseQueryFn } from '@reduxjs/toolkit/query';
import { TaskSnapshot } from '@/app/types/globalTypes';

export { SNAPSHOTABLE_FIELDS, pickSnapshotFields, diffFields } from '@/app/lib/taskSnapshots';

export const taskSnapshotEndpoints = (builder: EndpointBuilder<BaseQueryFn, string, string>) => ({
     getTaskSnapshots: builder.query<TaskSnapshot[], string>({
          query: (args) => rpc('getTaskSnapshots', args),
          providesTags: (_result, _error, taskId) => [{ type: 'TaskSnapshot', id: taskId }],
     }),

     restoreTaskSnapshot: builder.mutation<
          { success: boolean },
          { taskId: string; snapshotId: string; userId?: string }
     >({
          query: (args) => rpc('restoreTaskSnapshot', args),
          invalidatesTags: (_result, _error, { taskId }) => [
               { type: 'TaskSnapshot', id: taskId },
               { type: 'Task', id: taskId },
          ],
     }),
});
