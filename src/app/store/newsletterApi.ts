/**
 * Client endpoints of the newsletter module, injected into the main API slice.
 *
 * @module app/store/newsletterApi
 */

import { apiSlice } from './apiSlice';
import { rpc } from './rpcBaseQuery';
import type { NewsletterIssue, NewsletterIssueDraft, NewsletterIssueInput, NewsletterIssuePreview, NewsletterIssueSummary, NewsletterSettings, NewsletterImportResult, NewsletterImportRow, NewsletterList, NewsletterListInput, NewsletterSubscriberPage, NewsletterSubscriberStatus } from '@/app/types/newsletterTypes';

const api = apiSlice.enhanceEndpoints({ addTagTypes: ['NewsletterIssue', 'NewsletterSettings', 'NewsletterList', 'NewsletterSubscriber', 'OutreachAudit'] }).injectEndpoints({
     endpoints: (builder) => ({
          getNewsletterSettings: builder.query<NewsletterSettings, string>({
               query: (workspaceId) => rpc('getNewsletterSettings', workspaceId),
               providesTags: (_r, _e, workspaceId) => [{ type: 'NewsletterSettings', id: workspaceId }],
          }),

          saveNewsletterResendKey: builder.mutation<{ configured: boolean }, { workspaceId: string; apiKey: string }>({
               query: (args) => rpc('saveNewsletterResendKey', args),
               invalidatesTags: (_r, _e, { workspaceId }) => [{ type: 'NewsletterSettings', id: workspaceId }, { type: 'OutreachAudit', id: workspaceId }],
          }),

          getNewsletterLists: builder.query<NewsletterList[], string>({
               query: (workspaceId) => rpc('getNewsletterLists', workspaceId),
               providesTags: (_r, _e, workspaceId) => [{ type: 'NewsletterList', id: workspaceId }],
          }),

          createNewsletterList: builder.mutation<NewsletterList, { workspaceId: string; data: NewsletterListInput }>({
               query: (args) => rpc('createNewsletterList', args),
               invalidatesTags: (_r, _e, { workspaceId }) => [{ type: 'NewsletterList', id: workspaceId }, { type: 'OutreachAudit', id: workspaceId }],
          }),

          updateNewsletterList: builder.mutation<{ id: string }, { id: string; workspaceId: string; data: Partial<NewsletterListInput> }>({
               query: ({ id, data }) => rpc('updateNewsletterList', { id, data }),
               invalidatesTags: (_r, _e, { workspaceId }) => [{ type: 'NewsletterList', id: workspaceId }, { type: 'OutreachAudit', id: workspaceId }],
          }),

          deleteNewsletterList: builder.mutation<{ id: string }, { id: string; workspaceId: string }>({
               query: ({ id }) => rpc('deleteNewsletterList', id),
               invalidatesTags: (_r, _e, { workspaceId }) => [{ type: 'NewsletterList', id: workspaceId }, { type: 'OutreachAudit', id: workspaceId }],
          }),

          getNewsletterSubscribers: builder.query<NewsletterSubscriberPage, { listId: string; status?: NewsletterSubscriberStatus | null; search?: string; offset?: number }>({
               query: (args) => rpc('getNewsletterSubscribers', args),
               providesTags: (_r, _e, { listId }) => [{ type: 'NewsletterSubscriber', id: listId }],
          }),

          importNewsletterSubscribers: builder.mutation<NewsletterImportResult, { listId: string; workspaceId: string; rows: NewsletterImportRow[]; consentText: string }>({
               query: ({ listId, rows, consentText }) => rpc('importNewsletterSubscribers', { listId, rows, consentText }),
               invalidatesTags: (_r, _e, { listId, workspaceId }) => [{ type: 'NewsletterSubscriber', id: listId }, { type: 'NewsletterList', id: workspaceId }, { type: 'OutreachAudit', id: workspaceId }],
          }),

          unsubscribeNewsletterSubscriber: builder.mutation<{ id: string }, { listId: string; workspaceId: string; id: string }>({
               query: ({ listId, id }) => rpc('unsubscribeNewsletterSubscriber', { listId, id }),
               invalidatesTags: (_r, _e, { listId, workspaceId }) => [{ type: 'NewsletterSubscriber', id: listId }, { type: 'NewsletterList', id: workspaceId }],
          }),

          deleteNewsletterSubscriber: builder.mutation<{ id: string }, { listId: string; workspaceId: string; id: string }>({
               query: ({ listId, id }) => rpc('deleteNewsletterSubscriber', { listId, id }),
               invalidatesTags: (_r, _e, { listId, workspaceId }) => [{ type: 'NewsletterSubscriber', id: listId }, { type: 'NewsletterList', id: workspaceId }],
          }),

          saveNewsletterWebhookSecret: builder.mutation<{ configured: boolean }, { workspaceId: string; secret: string }>({
               query: (args) => rpc('saveNewsletterWebhookSecret', args),
               invalidatesTags: (_r, _e, { workspaceId }) => [{ type: 'NewsletterSettings', id: workspaceId }, { type: 'OutreachAudit', id: workspaceId }],
          }),

          getNewsletterIssues: builder.query<NewsletterIssueSummary[], string>({
               query: (listId) => rpc('getNewsletterIssues', listId),
               providesTags: (_r, _e, listId) => [{ type: 'NewsletterIssue', id: listId }],
          }),

          getNewsletterIssue: builder.query<NewsletterIssue, { listId: string; id: string }>({
               query: (args) => rpc('getNewsletterIssue', args),
               providesTags: (_r, _e, { id }) => [{ type: 'NewsletterIssue', id }],
          }),

          previewNewsletterIssue: builder.query<NewsletterIssuePreview, { listId: string; id: string; draft?: NewsletterIssueDraft }>({
               query: (args) => rpc('previewNewsletterIssue', args),
               providesTags: (_r, _e, { id }) => [{ type: 'NewsletterIssue', id }],
          }),

          createNewsletterIssue: builder.mutation<{ id: string }, { listId: string; subject: string }>({
               query: (args) => rpc('createNewsletterIssue', args),
               invalidatesTags: (_r, _e, { listId }) => [{ type: 'NewsletterIssue', id: listId }],
          }),

          updateNewsletterIssue: builder.mutation<{ id: string }, { listId: string; id: string; data: NewsletterIssueInput }>({
               query: (args) => rpc('updateNewsletterIssue', args),
               invalidatesTags: (_r, _e, { listId, id }) => [{ type: 'NewsletterIssue', id: listId }, { type: 'NewsletterIssue', id }],
          }),

          deleteNewsletterIssue: builder.mutation<{ id: string }, { listId: string; id: string }>({
               query: (args) => rpc('deleteNewsletterIssue', args),
               invalidatesTags: (_r, _e, { listId }) => [{ type: 'NewsletterIssue', id: listId }],
          }),

          sendNewsletterTest: builder.mutation<{ to: string }, { listId: string; id: string }>({
               query: (args) => rpc('sendNewsletterTest', args),
          }),

          sendNewsletterIssue: builder.mutation<{ queued: number }, { listId: string; id: string; workspaceId: string }>({
               query: ({ listId, id }) => rpc('sendNewsletterIssue', { listId, id }),
               invalidatesTags: (_r, _e, { listId, id, workspaceId }) => [{ type: 'NewsletterIssue', id: listId }, { type: 'NewsletterIssue', id }, { type: 'OutreachAudit', id: workspaceId }],
          }),

          scheduleNewsletterIssue: builder.mutation<{ scheduled_at: string; recipients: number }, { listId: string; id: string; at: string; workspaceId: string }>({
               query: ({ listId, id, at }) => rpc('scheduleNewsletterIssue', { listId, id, at }),
               invalidatesTags: (_r, _e, { listId, id, workspaceId }) => [{ type: 'NewsletterIssue', id: listId }, { type: 'NewsletterIssue', id }, { type: 'OutreachAudit', id: workspaceId }],
          }),

          cancelNewsletterSchedule: builder.mutation<{ id: string }, { listId: string; id: string; workspaceId: string }>({
               query: ({ listId, id }) => rpc('cancelNewsletterSchedule', { listId, id }),
               invalidatesTags: (_r, _e, { listId, id, workspaceId }) => [{ type: 'NewsletterIssue', id: listId }, { type: 'NewsletterIssue', id }, { type: 'OutreachAudit', id: workspaceId }],
          }),
     }),
});

export const newsletterApi = api;

export const {
     useSaveNewsletterWebhookSecretMutation,
     useGetNewsletterIssuesQuery,
     useGetNewsletterIssueQuery,
     usePreviewNewsletterIssueQuery,
     useCreateNewsletterIssueMutation,
     useUpdateNewsletterIssueMutation,
     useDeleteNewsletterIssueMutation,
     useSendNewsletterTestMutation,
     useSendNewsletterIssueMutation,
     useScheduleNewsletterIssueMutation,
     useCancelNewsletterScheduleMutation,
     useGetNewsletterSettingsQuery,
     useSaveNewsletterResendKeyMutation,
     useGetNewsletterListsQuery,
     useCreateNewsletterListMutation,
     useUpdateNewsletterListMutation,
     useDeleteNewsletterListMutation,
     useGetNewsletterSubscribersQuery,
     useImportNewsletterSubscribersMutation,
     useUnsubscribeNewsletterSubscriberMutation,
     useDeleteNewsletterSubscriberMutation,
} = api;
