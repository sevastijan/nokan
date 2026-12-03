import { rpc } from '../rpcBaseQuery';
import { EndpointBuilder, BaseQueryFn } from '@reduxjs/toolkit/query';
import type { NotificationPreferences, NotificationPreferencesInput } from '@/app/types/emailTypes';

export const preferencesEndpoints = (builder: EndpointBuilder<BaseQueryFn, string, string>) => ({
     getNotificationPreferences: builder.query<NotificationPreferences, string>({
          query: (args) => rpc('getNotificationPreferences', args),
          providesTags: (_result, _error, userId) => [{ type: 'NotificationPreferences' as const, id: userId }],
     }),

     updateNotificationPreferences: builder.mutation<
          NotificationPreferences,
          { userId: string; preferences: NotificationPreferencesInput }
     >({
          query: (args) => rpc('updateNotificationPreferences', args),
          invalidatesTags: (_result, _error, { userId }) => [{ type: 'NotificationPreferences' as const, id: userId }],
     }),
});
