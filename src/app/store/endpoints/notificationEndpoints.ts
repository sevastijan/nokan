import { rpc } from '../rpcBaseQuery';
import { EndpointBuilder, BaseQueryFn } from '@reduxjs/toolkit/query';

interface Notification {
     id: string;
     user_id: string;
     type: string;
     task_id?: string;
     board_id?: string;
     link?: string | null;
     message: string;
     read: boolean;
     created_at: string;
}

export const notificationEndpoints = (builder: EndpointBuilder<BaseQueryFn, string, string>) => ({
     addNotification: builder.mutation<
          Notification,
          {
               user_id: string;
               type: string;
               task_id?: string;
               board_id?: string;
               message: string;
          }
     >({
          query: (args) => rpc('addNotification', args),
          invalidatesTags: (_result, _error, { user_id }) => [{ type: 'Notification', id: user_id }],
     }),

     getNotifications: builder.query<Notification[], string>({
          query: (args) => rpc('getNotifications', args),
          providesTags: (result, _error, userId) => (result ? [{ type: 'Notification', id: userId }] : []),
     }),

     deleteNotification: builder.mutation<{ id: string; user_id?: string }, { id: string }>({
          query: (args) => rpc('deleteNotification', args),
          invalidatesTags: (result) => (result?.user_id ? [{ type: 'Notification', id: result.user_id }] : ['Notification']),
     }),

     markNotificationRead: builder.mutation<{ id: string; user_id?: string }, { id: string }>({
          query: (args) => rpc('markNotificationRead', args),
          invalidatesTags: (result) => (result?.user_id ? [{ type: 'Notification', id: result.user_id }] : ['Notification']),
     }),
});
