/**
 * Client endpoints of the automatic lead messages, injected into the main API slice.
 *
 * @module app/store/leadAutomationApi
 */

import { apiSlice } from './apiSlice';
import { rpc } from './rpcBaseQuery';
import type { LeadMessage, LeadMessageChannel, LeadScenario, LeadScenarioCandidate, LeadScenarioInput } from '@/app/types/leadAutomationTypes';

const api = apiSlice.enhanceEndpoints({ addTagTypes: ['LeadMessage', 'LeadScenario', 'LeadScenarioCandidate'] }).injectEndpoints({
     endpoints: (builder) => ({
          getLeadMessages: builder.query<LeadMessage[], string>({
               query: (dealId) => rpc('getLeadMessages', dealId),
               providesTags: (_r, _e, dealId) => [{ type: 'LeadMessage', id: dealId }],
          }),

          resendLeadMessage: builder.mutation<{ deal_id: string }, string>({
               query: (id) => rpc('resendLeadMessage', id),
               invalidatesTags: ['LeadMessage', 'LeadScenario'],
          }),

          getLeadScenarios: builder.query<LeadScenario[], void>({
               query: () => rpc('getLeadScenarios', undefined),
               providesTags: ['LeadScenario'],
          }),

          updateLeadScenario: builder.mutation<{ id: string }, { id: string; data: LeadScenarioInput }>({
               query: (args) => rpc('updateLeadScenario', args),
               invalidatesTags: ['LeadScenario', 'LeadScenarioCandidate'],
          }),

          saveLeadScenarioKey: builder.mutation<{ problem: string | null }, { id: string; channel: LeadMessageChannel; key: string }>({
               query: (args) => rpc('saveLeadScenarioKey', args),
               invalidatesTags: ['LeadScenario', 'LeadMessage'],
          }),

          setLeadScenarioActive: builder.mutation<{ id: string }, { id: string; active: boolean }>({
               query: (args) => rpc('setLeadScenarioActive', args),
               invalidatesTags: ['LeadScenario', 'LeadMessage'],
          }),

          testLeadScenario: builder.mutation<{ to: string }, { id: string; channel: LeadMessageChannel; to: string }>({
               query: (args) => rpc('testLeadScenario', args),
          }),

          getLeadScenarioCandidates: builder.query<LeadScenarioCandidate[], string>({
               query: (id) => rpc('getLeadScenarioCandidates', id),
               providesTags: ['LeadScenarioCandidate'],
          }),

          addLeadsToScenario: builder.mutation<{ planned: number }, { id: string; dealIds: string[] }>({
               query: (args) => rpc('addLeadsToScenario', args),
               invalidatesTags: ['LeadScenario', 'LeadScenarioCandidate', 'LeadMessage'],
          }),
     }),
});

export const {
     useGetLeadMessagesQuery,
     useResendLeadMessageMutation,
     useGetLeadScenariosQuery,
     useUpdateLeadScenarioMutation,
     useSaveLeadScenarioKeyMutation,
     useSetLeadScenarioActiveMutation,
     useTestLeadScenarioMutation,
     useGetLeadScenarioCandidatesQuery,
     useAddLeadsToScenarioMutation,
} = api;
