/**
 * Client endpoints of the outreach (cold mailing) module, injected into the main
 * API slice so the module stays in its own file.
 *
 * @module app/store/outreachApi
 */

import { apiSlice } from './apiSlice';
import { rpc } from './rpcBaseQuery';
import type { OutreachAuditEntry, OutreachGoogleClientInfo, OutreachMailbox, OutreachMember, OutreachRole, OutreachWorkspace } from '@/app/types/outreachTypes';

const api = apiSlice.enhanceEndpoints({ addTagTypes: ['OutreachAccess', 'OutreachWorkspace', 'OutreachMember', 'OutreachAudit', 'OutreachMailbox', 'OutreachGoogle'] }).injectEndpoints({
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
     }),
});

export const outreachApi = api;

export const {
     useGetOutreachAccessQuery,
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
     useUpdateOutreachMailboxMutation,
     useRemoveOutreachMailboxMutation,
     useCheckOutreachMailboxMutation,
     useSendOutreachTestEmailMutation,
} = api;
