/**
 * Client endpoints of the outreach (cold mailing) module, injected into the main
 * API slice so the module stays in its own file.
 *
 * @module app/store/outreachApi
 */

import { apiSlice } from './apiSlice';
import { rpc } from './rpcBaseQuery';
import type { OutreachAttentionItem, OutreachAuditEntry, OutreachConsent, OutreachContactOption, OutreachEnrollment, OutreachEnrollResult, OutreachGoogleClientInfo, OutreachHandleReplyResult, OutreachImportRow, OutreachMailbox, OutreachMember, OutreachPreview, OutreachReplyList, OutreachReplyOutcome, OutreachReplyThread, OutreachRole, OutreachSendAs, OutreachSendReadiness, OutreachSequence, OutreachSequenceKind, OutreachSequenceResults, OutreachSequenceStatus, OutreachSequenceSummary, OutreachStep, OutreachSuppression, OutreachWorkspace } from '@/app/types/outreachTypes';

const api = apiSlice.enhanceEndpoints({ addTagTypes: ['OutreachAccess', 'OutreachWorkspace', 'OutreachMember', 'OutreachAudit', 'OutreachMailbox', 'OutreachGoogle', 'OutreachSequence', 'OutreachEnrollment', 'OutreachSuppression', 'OutreachReply'] }).injectEndpoints({
     endpoints: (builder) => ({
          getOutreachAccess: builder.query<{ allowed: boolean; canCreate: boolean }, void>({
               query: () => rpc('getOutreachAccess', undefined),
               providesTags: ['OutreachAccess'],
          }),

          getOutreachWorkspaces: builder.query<OutreachWorkspace[], void>({
               query: () => rpc('getOutreachWorkspaces', undefined),
               providesTags: [{ type: 'OutreachWorkspace', id: 'LIST' }],
          }),

          createOutreachWorkspace: builder.mutation<OutreachWorkspace, Pick<OutreachWorkspace, 'name'> & Partial<Pick<OutreachWorkspace, 'slug' | 'privacy_url' | 'legal_footer'>>>({
               query: (args) => rpc('createOutreachWorkspace', args),
               invalidatesTags: [{ type: 'OutreachWorkspace', id: 'LIST' }, 'OutreachAccess'],
          }),

          updateOutreachWorkspace: builder.mutation<{ id: string }, { id: string; data: Partial<Pick<OutreachWorkspace, 'name' | 'privacy_url' | 'legal_footer'>> }>({
               query: (args) => rpc('updateOutreachWorkspace', args),
               invalidatesTags: (_r, _e, { id }) => [{ type: 'OutreachWorkspace', id: 'LIST' }, { type: 'OutreachAudit', id }],
          }),

          deleteOutreachWorkspace: builder.mutation<{ id: string }, string>({
               query: (id) => rpc('deleteOutreachWorkspace', id),
               invalidatesTags: [{ type: 'OutreachWorkspace', id: 'LIST' }, 'OutreachAccess'],
          }),

          getOutreachMembers: builder.query<OutreachMember[], string>({
               query: (workspaceId) => rpc('getOutreachMembers', workspaceId),
               providesTags: (_r, _e, workspaceId) => [{ type: 'OutreachMember', id: workspaceId }],
          }),

          addOutreachMember: builder.mutation<OutreachMember, { workspaceId: string; email: string; role: OutreachRole }>({
               query: (args) => rpc('addOutreachMember', args),
               invalidatesTags: (_r, _e, { workspaceId }) => [{ type: 'OutreachMember', id: workspaceId }, { type: 'OutreachAudit', id: workspaceId }, { type: 'OutreachWorkspace', id: 'LIST' }],
          }),

          updateOutreachMemberRole: builder.mutation<{ id: string }, { id: string; role: OutreachRole; workspaceId: string }>({
               query: ({ id, role }) => rpc('updateOutreachMemberRole', { id, role }),
               invalidatesTags: (_r, _e, { workspaceId }) => [{ type: 'OutreachMember', id: workspaceId }, { type: 'OutreachAudit', id: workspaceId }],
          }),

          removeOutreachMember: builder.mutation<{ id: string }, { id: string; workspaceId: string }>({
               query: ({ id }) => rpc('removeOutreachMember', id),
               invalidatesTags: (_r, _e, { workspaceId }) => [{ type: 'OutreachMember', id: workspaceId }, { type: 'OutreachAudit', id: workspaceId }, { type: 'OutreachWorkspace', id: 'LIST' }],
          }),

          getOutreachAuditLog: builder.query<OutreachAuditEntry[], string>({
               query: (workspaceId) => rpc('getOutreachAuditLog', workspaceId),
               providesTags: (_r, _e, workspaceId) => [{ type: 'OutreachAudit', id: workspaceId }],
          }),

          getOutreachGoogleClient: builder.query<OutreachGoogleClientInfo, void>({
               query: () => rpc('getOutreachGoogleClient', undefined),
               providesTags: ['OutreachGoogle'],
          }),

          saveOutreachGoogleClient: builder.mutation<{ configured: true }, { clientId: string; clientSecret: string }>({
               query: (args) => rpc('saveOutreachGoogleClient', args),
               invalidatesTags: ['OutreachGoogle'],
          }),

          getOutreachMailboxes: builder.query<OutreachMailbox[], string>({
               query: (workspaceId) => rpc('getOutreachMailboxes', workspaceId),
               providesTags: (_r, _e, workspaceId) => [{ type: 'OutreachMailbox', id: workspaceId }],
          }),

          getOutreachMailboxAliases: builder.query<OutreachSendAs[], string>({
               query: (id) => rpc('getOutreachMailboxAliases', id),
          }),

          updateOutreachMailbox: builder.mutation<{ id: string }, { id: string; workspaceId: string; data: Partial<OutreachMailbox> }>({
               query: ({ id, data }) => rpc('updateOutreachMailbox', { id, data }),
               invalidatesTags: (_r, _e, { workspaceId }) => [{ type: 'OutreachMailbox', id: workspaceId }, { type: 'OutreachAudit', id: workspaceId }],
          }),

          removeOutreachMailbox: builder.mutation<{ id: string }, { id: string; workspaceId: string }>({
               query: ({ id }) => rpc('removeOutreachMailbox', id),
               invalidatesTags: (_r, _e, { workspaceId }) => [{ type: 'OutreachMailbox', id: workspaceId }, { type: 'OutreachAudit', id: workspaceId }, { type: 'OutreachWorkspace', id: 'LIST' }],
          }),

          checkOutreachMailbox: builder.mutation<{ status: string; reason: string | null }, { id: string; workspaceId: string }>({
               query: ({ id }) => rpc('checkOutreachMailbox', id),
               invalidatesTags: (_r, _e, { workspaceId }) => [{ type: 'OutreachMailbox', id: workspaceId }],
          }),

          sendOutreachTestEmail: builder.mutation<{ sentTo: string }, { id: string; workspaceId: string }>({
               query: ({ id }) => rpc('sendOutreachTestEmail', id),
               invalidatesTags: (_r, _e, { workspaceId }) => [{ type: 'OutreachMailbox', id: workspaceId }, { type: 'OutreachAudit', id: workspaceId }],
          }),

          getOutreachSequences: builder.query<OutreachSequenceSummary[], string>({
               query: (workspaceId) => rpc('getOutreachSequences', workspaceId),
               providesTags: (_r, _e, workspaceId) => [{ type: 'OutreachSequence', id: `ws-${workspaceId}` }],
          }),

          getOutreachAttention: builder.query<OutreachAttentionItem[], string>({
               query: (workspaceId) => rpc('getOutreachAttention', workspaceId),
               providesTags: (_r, _e, workspaceId) => [{ type: 'OutreachSequence', id: `ws-${workspaceId}` }, { type: 'OutreachMailbox', id: workspaceId }],
          }),

          getOutreachReplies: builder.query<OutreachReplyList, { workspaceId: string; filter: 'open' | 'all' }>({
               query: (args) => rpc('getOutreachReplies', args),
               providesTags: (_r, _e, { workspaceId }) => [{ type: 'OutreachReply', id: workspaceId }],
          }),

          getOutreachReply: builder.query<OutreachReplyThread, string>({
               query: (id) => rpc('getOutreachReply', id),
               providesTags: (_r, _e, id) => [{ type: 'OutreachReply', id }, { type: 'OutreachReply', id: 'THREAD' }],
          }),

          // A decision changes the lists, the counts of the space, the consent and block list, and the offer campaign's recipients
          handleOutreachReply: builder.mutation<OutreachHandleReplyResult, { id: string; workspaceId: string; outcome: OutreachReplyOutcome; sequenceId?: string; confirmed?: boolean }>({
               query: ({ id, outcome, sequenceId, confirmed }) => rpc('handleOutreachReply', { id, outcome, sequenceId, confirmed }),
               invalidatesTags: (result, _e, { id, workspaceId }) => [
                    { type: 'OutreachReply', id: workspaceId },
                    { type: 'OutreachReply', id },
                    { type: 'OutreachWorkspace', id: 'LIST' },
                    { type: 'OutreachSequence', id: `ws-${workspaceId}` },
                    { type: 'OutreachSuppression', id: workspaceId },
                    ...(result?.sequence_id ? [{ type: 'OutreachEnrollment' as const, id: result.sequence_id }, { type: 'OutreachSequence' as const, id: result.sequence_id }] : []),
               ],
          }),

          getOutreachSequenceResults: builder.query<OutreachSequenceResults, string>({
               query: (sequenceId) => rpc('getOutreachSequenceResults', sequenceId),
               providesTags: (_r, _e, sequenceId) => [{ type: 'OutreachSequence', id: sequenceId }, { type: 'OutreachEnrollment', id: sequenceId }],
          }),

          getOutreachSequence: builder.query<OutreachSequence, string>({
               query: (id) => rpc('getOutreachSequence', id),
               providesTags: (_r, _e, id) => [{ type: 'OutreachSequence', id }],
          }),

          createOutreachSequence: builder.mutation<{ id: string }, { workspaceId: string; name: string; kind?: OutreachSequenceKind }>({
               query: (args) => rpc('createOutreachSequence', args),
               invalidatesTags: (_r, _e, { workspaceId }) => [{ type: 'OutreachSequence', id: `ws-${workspaceId}` }, { type: 'OutreachWorkspace', id: 'LIST' }, { type: 'OutreachReply', id: 'THREAD' }],
          }),

          updateOutreachSequence: builder.mutation<{ id: string }, { id: string; workspaceId: string; data: { name?: string; kind?: OutreachSequenceKind; min_gap_seconds?: number; max_gap_seconds?: number; skip_holidays?: boolean; mailbox_ids?: string[] } }>({
               query: ({ id, data }) => rpc('updateOutreachSequence', { id, data }),
               invalidatesTags: (_r, _e, { id, workspaceId }) => [{ type: 'OutreachSequence', id }, { type: 'OutreachSequence', id: `ws-${workspaceId}` }],
          }),

          getOutreachSendReadiness: builder.query<OutreachSendReadiness, { sequenceId: string; workspaceId: string }>({
               query: ({ sequenceId }) => rpc('getOutreachSendReadiness', sequenceId),
               providesTags: (_r, _e, { sequenceId, workspaceId }) => [{ type: 'OutreachSequence', id: sequenceId }, { type: 'OutreachEnrollment', id: sequenceId }, { type: 'OutreachMailbox', id: workspaceId }, { type: 'OutreachWorkspace', id: 'LIST' }, { type: 'OutreachSuppression', id: workspaceId }],
          }),

          saveOutreachSteps: builder.mutation<{ count: number }, { sequenceId: string; workspaceId: string; steps: OutreachStep[] }>({
               query: ({ sequenceId, steps }) => rpc('saveOutreachSteps', { sequenceId, steps }),
               invalidatesTags: (_r, _e, { sequenceId, workspaceId }) => [{ type: 'OutreachSequence', id: sequenceId }, { type: 'OutreachSequence', id: `ws-${workspaceId}` }],
          }),

          setOutreachSequenceStatus: builder.mutation<{ id: string; status: OutreachSequenceStatus }, { id: string; workspaceId: string; status: Exclude<OutreachSequenceStatus, 'draft'> }>({
               query: ({ id, status }) => rpc('setOutreachSequenceStatus', { id, status }),
               invalidatesTags: (_r, _e, { id, workspaceId }) => [{ type: 'OutreachSequence', id }, { type: 'OutreachSequence', id: `ws-${workspaceId}` }, { type: 'OutreachAudit', id: workspaceId }],
          }),

          deleteOutreachSequence: builder.mutation<{ id: string }, { id: string; workspaceId: string }>({
               query: ({ id }) => rpc('deleteOutreachSequence', id),
               invalidatesTags: (_r, _e, { workspaceId }) => [{ type: 'OutreachSequence', id: `ws-${workspaceId}` }, { type: 'OutreachWorkspace', id: 'LIST' }],
          }),

          previewOutreachStep: builder.query<OutreachPreview, { sequenceId: string; position: number; contactId?: string | null; variables?: Record<string, string>; draft?: { subject: string; body: string } | null }>({
               query: (args) => rpc('previewOutreachStep', args),
               providesTags: (_r, _e, { sequenceId }) => [{ type: 'OutreachSequence', id: sequenceId }],
          }),

          sendOutreachStepTest: builder.mutation<{ to: string }, { sequenceId: string; position: number; contactId?: string | null }>({
               query: (args) => rpc('sendOutreachStepTest', args),
               // The sending tab's checklist shows whether a test went out
               invalidatesTags: (_r, _e, { sequenceId }) => [{ type: 'OutreachSequence', id: sequenceId }],
          }),

          getOutreachContactOptions: builder.query<OutreachContactOption[], { sequenceId: string; query?: string }>({
               query: (args) => rpc('getOutreachContactOptions', args),
               providesTags: (_r, _e, { sequenceId }) => [{ type: 'OutreachEnrollment', id: sequenceId }],
          }),

          getOutreachEnrollments: builder.query<OutreachEnrollment[], string>({
               query: (sequenceId) => rpc('getOutreachEnrollments', sequenceId),
               providesTags: (_r, _e, sequenceId) => [{ type: 'OutreachEnrollment', id: sequenceId }],
          }),

          enrollOutreachContacts: builder.mutation<OutreachEnrollResult, { sequenceId: string; workspaceId: string; contacts: Array<{ contactId: string; variables?: Record<string, string> }> }>({
               query: ({ sequenceId, contacts }) => rpc('enrollOutreachContacts', { sequenceId, contacts }),
               invalidatesTags: (_r, _e, { sequenceId, workspaceId }) => [{ type: 'OutreachEnrollment', id: sequenceId }, { type: 'OutreachSequence', id: sequenceId }, { type: 'OutreachSequence', id: `ws-${workspaceId}` }, { type: 'OutreachAudit', id: workspaceId }],
          }),

          importOutreachRecipients: builder.mutation<OutreachEnrollResult, { sequenceId: string; workspaceId: string; rows: OutreachImportRow[] }>({
               query: ({ sequenceId, rows }) => rpc('importOutreachRecipients', { sequenceId, rows }),
               invalidatesTags: (_r, _e, { sequenceId, workspaceId }) => [{ type: 'OutreachEnrollment', id: sequenceId }, { type: 'OutreachSequence', id: sequenceId }, { type: 'OutreachSequence', id: `ws-${workspaceId}` }, { type: 'OutreachAudit', id: workspaceId }],
          }),

          updateOutreachEnrollment: builder.mutation<{ id: string }, { id: string; sequenceId: string; data: { variables?: Record<string, string>; status?: 'active' | 'paused' } }>({
               query: ({ id, data }) => rpc('updateOutreachEnrollment', { id, data }),
               invalidatesTags: (_r, _e, { sequenceId }) => [{ type: 'OutreachEnrollment', id: sequenceId }, { type: 'OutreachSequence', id: sequenceId }],
          }),

          removeOutreachEnrollment: builder.mutation<{ id: string }, { id: string; sequenceId: string }>({
               query: ({ id }) => rpc('removeOutreachEnrollment', id),
               invalidatesTags: (_r, _e, { sequenceId }) => [{ type: 'OutreachEnrollment', id: sequenceId }, { type: 'OutreachSequence', id: sequenceId }],
          }),

          setOutreachContactConsent: builder.mutation<{ id: string; consent_status: OutreachConsent }, { workspaceId: string; sequenceId: string; contactId: string; status: OutreachConsent; source?: string }>({
               query: ({ workspaceId, contactId, status, source }) => rpc('setOutreachContactConsent', { workspaceId, contactId, status, source }),
               invalidatesTags: (_r, _e, { sequenceId, workspaceId }) => [{ type: 'OutreachEnrollment', id: sequenceId }, { type: 'OutreachAudit', id: workspaceId }],
          }),

          getOutreachSuppressions: builder.query<OutreachSuppression[], string>({
               query: (workspaceId) => rpc('getOutreachSuppressions', workspaceId),
               providesTags: (_r, _e, workspaceId) => [{ type: 'OutreachSuppression', id: workspaceId }],
          }),

          addOutreachSuppressions: builder.mutation<{ added: number; invalid: string[] }, { workspaceId: string; values: string[] }>({
               query: (args) => rpc('addOutreachSuppressions', args),
               invalidatesTags: (_r, _e, { workspaceId }) => [{ type: 'OutreachSuppression', id: workspaceId }, { type: 'OutreachAudit', id: workspaceId }, 'OutreachEnrollment', 'OutreachSequence'],
          }),

          removeOutreachSuppression: builder.mutation<{ id: string }, { workspaceId: string; id: string }>({
               query: (args) => rpc('removeOutreachSuppression', args),
               invalidatesTags: (_r, _e, { workspaceId }) => [{ type: 'OutreachSuppression', id: workspaceId }, { type: 'OutreachAudit', id: workspaceId }],
          }),
     }),
});

export const outreachApi = api;

export const {
     useGetOutreachAccessQuery,
     useGetOutreachRepliesQuery,
     useGetOutreachReplyQuery,
     useHandleOutreachReplyMutation,
     useGetOutreachWorkspacesQuery,
     useCreateOutreachWorkspaceMutation,
     useUpdateOutreachWorkspaceMutation,
     useDeleteOutreachWorkspaceMutation,
     useGetOutreachMembersQuery,
     useAddOutreachMemberMutation,
     useUpdateOutreachMemberRoleMutation,
     useRemoveOutreachMemberMutation,
     useGetOutreachAuditLogQuery,
     useGetOutreachGoogleClientQuery,
     useSaveOutreachGoogleClientMutation,
     useGetOutreachMailboxesQuery,
     useGetOutreachMailboxAliasesQuery,
     useUpdateOutreachMailboxMutation,
     useRemoveOutreachMailboxMutation,
     useCheckOutreachMailboxMutation,
     useSendOutreachTestEmailMutation,
     useGetOutreachSequencesQuery,
     useGetOutreachAttentionQuery,
     useGetOutreachSequenceResultsQuery,
     useGetOutreachSequenceQuery,
     useCreateOutreachSequenceMutation,
     useUpdateOutreachSequenceMutation,
     useGetOutreachSendReadinessQuery,
     useSaveOutreachStepsMutation,
     useSetOutreachSequenceStatusMutation,
     useDeleteOutreachSequenceMutation,
     usePreviewOutreachStepQuery,
     useSendOutreachStepTestMutation,
     useGetOutreachContactOptionsQuery,
     useGetOutreachEnrollmentsQuery,
     useEnrollOutreachContactsMutation,
     useImportOutreachRecipientsMutation,
     useUpdateOutreachEnrollmentMutation,
     useRemoveOutreachEnrollmentMutation,
     useSetOutreachContactConsentMutation,
     useGetOutreachSuppressionsQuery,
     useAddOutreachSuppressionsMutation,
     useRemoveOutreachSuppressionMutation,
} = api;
