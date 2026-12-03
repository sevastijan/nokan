import { rpc } from '../rpcBaseQuery';
import { EndpointBuilder, BaseQueryFn } from '@reduxjs/toolkit/query';
import { ClientSubmission } from '@/app/types/globalTypes';

export const submissionEndpoints = (builder: EndpointBuilder<BaseQueryFn, string, string>) => ({
     createSubmission: builder.mutation<
          ClientSubmission,
          {
               title: string;
               description: string;
               priority: string;
               client_id: string;
               board_id: string;
          }
     >({
          query: (args) => rpc('createSubmission', args),
          invalidatesTags: [{ type: 'Submission', id: 'LIST' }],
     }),

     getAllSubmissions: builder.query<ClientSubmission[], void>({
          query: () => rpc('getAllSubmissions', undefined),
          providesTags: (result) => {
               if (!result) return [{ type: 'Submission', id: 'LIST' }];
               return [...result.map((s) => ({ type: 'Submission' as const, id: s.submission_id })), { type: 'Submission', id: 'LIST' }];
          },
     }),

     updateSubmission: builder.mutation<ClientSubmission, { submissionId: string; taskId: string; data: { title?: string; description?: string; priority?: string } }>({
          query: (args) => rpc('updateSubmission', args),
          invalidatesTags: (_result, _error, { submissionId }) => [
               { type: 'Submission', id: submissionId },
               { type: 'Submission', id: 'LIST' },
          ],
     }),

     deleteSubmission: builder.mutation<void, { submissionId: string; taskId: string }>({
          query: (args) => rpc('deleteSubmission', args),
          invalidatesTags: [{ type: 'Submission', id: 'LIST' }],
     }),
});
