import { rpc } from '../rpcBaseQuery';
import { EndpointBuilder, BaseQueryFn } from '@reduxjs/toolkit/query';
import { Task, TaskDetail, Attachment } from '@/app/types/globalTypes';

export interface UserTask {
     id: string;
     /** Human-readable key such as `NG-12`. */
     key?: string | null;
     title: string;
     description: string;
     column_id: string;
     board_id: string;
     board_title: string;
     priority: string;
     priority_info: { id: string; label: string; color: string } | null;
     user_id?: string;
     completed: boolean;
     created_at?: string;
     updated_at?: string;
     due_date?: string | null;
     type?: 'task' | 'story' | 'bug';
     collaborators: Array<{
          id: string;
          name: string;
          email: string;
          image?: string | null;
          custom_name?: string | null;
          custom_image?: string | null;
     }>;
}

export const taskEndpoints = (builder: EndpointBuilder<BaseQueryFn, string, string>) => ({
     getUserTasks: builder.query<UserTask[], string>({
          query: (args) => rpc('getUserTasks', args),
          providesTags: ['UserTasks'],
     }),

     addTask: builder.mutation<Task, Partial<TaskDetail> & { column_id: string }>({
          query: (args) => rpc('addTask', args),
          invalidatesTags: (_result, _error, { column_id }) => [{ type: 'Column', id: column_id }],
     }),

     addStarterTask: builder.mutation<
          Task,
          {
               templateTaskId: string;
               boardId: string;
               columnId: string;
               order: number;
          }
     >({
          query: (args) => rpc('addStarterTask', args),
          invalidatesTags: (_res, _err, { columnId }) => [{ type: 'Column', id: columnId }],
     }),

     getTaskById: builder.query<TaskDetail, { taskId: string }>({
          query: (args) => rpc('getTaskById', args),
          providesTags: (_result, _error, { taskId }) => [{ type: 'Task', id: taskId }],
     }),

     getTasksWithDates: builder.query<Task[], string>({
          query: (args) => rpc('getTasksWithDates', args),
          providesTags: (result) => (result ? result.map((t) => ({ type: 'TasksWithDates' as const, id: t.id })) : []),
     }),

     removeTask: builder.mutation<{ id: string; columnId: string }, { taskId: string; columnId: string }>({
          query: (args) => rpc('removeTask', args),
          invalidatesTags: (_result, _error, { columnId }) => [{ type: 'Column', id: columnId }],
     }),

     updateTask: builder.mutation<Task, { taskId: string; data: Partial<TaskDetail>; userId?: string }>({
          query: (args) => rpc('updateTask', args),
          invalidatesTags: (_result, _error, { taskId, data }) => {
               const tags: Array<{ type: string; id: string }> = [{ type: 'Task', id: taskId }, { type: 'TaskSnapshot', id: taskId }];

               if (data.column_id) {
                    tags.push({ type: 'Column', id: data.column_id });
               }

               if (data.start_date || data.end_date || data.due_date) {
                    tags.push({ type: 'TasksWithDates', id: taskId });
               }

               if (data.recurrence_column_id) {
                    tags.push({ type: 'Column', id: data.recurrence_column_id });
               }

               return tags;
          },
     }),

     updateTaskCompletion: builder.mutation<{ success: boolean }, { taskId: string; completed: boolean }>({
          query: (args) => rpc('updateTaskCompletion', args),
          invalidatesTags: (_result, _error, { taskId }) => [
               { type: 'Task', id: taskId },
               { type: 'Column', id: 'LIST' },
               'UserTasks',
          ],
     }),

     updateTaskDates: builder.mutation<void, { taskId: string; start_date: string | null; end_date: string | null }>({
          query: (args) => rpc('updateTaskDates', args),
          invalidatesTags: (_result, _error, { taskId }) => [
               { type: 'Task', id: taskId },
               { type: 'TasksWithDates', id: taskId },
          ],
     }),

     uploadAttachment: builder.mutation<Attachment, { file: File; taskId: string; userId?: string }>({
          async queryFn({ file, taskId }) {
               try {
                    const formData = new FormData();
                    formData.append('file', file);
                    formData.append('taskId', taskId);

                    const response = await fetch('/api/upload', {
                         method: 'POST',
                         body: formData,
                    });

                    if (!response.ok) {
                         const error = await response.json();
                         throw new Error(error.error || 'Upload failed');
                    }

                    const { attachment } = await response.json();

                    if (!attachment) {
                         throw new Error('No attachment returned from API');
                    }

                    return { data: attachment };
               } catch (err) {
                    const error = err as Error;
                    console.error('[apiSlice.uploadAttachment] error:', error);
                    return { error: { status: 'CUSTOM_ERROR', error: error.message } };
               }
          },
          invalidatesTags: (_result, _error, arg) => [{ type: 'Task', id: arg.taskId }, { type: 'TaskSnapshot', id: arg.taskId }],
     }),

     getPriorities: builder.query<{ id: string; label: string; color: string }[], void>({
          query: () => rpc('getPriorities', undefined),
          providesTags: ['Priority'],
     }),

     getSubtasks: builder.query<Task[], { storyId: string }>({
          query: (args) => rpc('getSubtasks', args),
          providesTags: (_result, _error, { storyId }) => [{ type: 'Task', id: `subtasks-${storyId}` }],
     }),

     addSubtask: builder.mutation<Task, { storyId: string; title: string; boardId: string; columnId: string; userId?: string }>({
          query: (args) => rpc('addSubtask', args),
          invalidatesTags: (_result, _error, { storyId }) => [
               { type: 'Task', id: `subtasks-${storyId}` },
               { type: 'Task', id: storyId },
          ],
     }),

     updateSubtaskCompletion: builder.mutation<void, { subtaskId: string; completed: boolean; storyId: string; userId?: string }>({
          query: (args) => rpc('updateSubtaskCompletion', args),
          invalidatesTags: (_result, _error, { storyId, subtaskId }) => [
               { type: 'Task', id: `subtasks-${storyId}` },
               { type: 'Task', id: storyId },
               { type: 'Task', id: subtaskId },
          ],
     }),

     removeSubtask: builder.mutation<void, { subtaskId: string; storyId: string; userId?: string }>({
          query: (args) => rpc('removeSubtask', args),
          invalidatesTags: (_result, _error, { storyId }) => [
               { type: 'Task', id: `subtasks-${storyId}` },
               { type: 'Task', id: storyId },
          ],
     }),

     reorderSubtasks: builder.mutation<void, { storyId: string; subtaskIds: string[] }>({
          query: (args) => rpc('reorderSubtasks', args),
          invalidatesTags: (_result, _error, { storyId }) => [{ type: 'Task', id: `subtasks-${storyId}` }],
     }),

     updateTaskType: builder.mutation<Task, { taskId: string; type: 'task' | 'story' | 'bug'; userId?: string }>({
          query: (args) => rpc('updateTaskType', args),
          invalidatesTags: (_result, _error, { taskId }) => [{ type: 'Task', id: taskId }],
     }),
});
