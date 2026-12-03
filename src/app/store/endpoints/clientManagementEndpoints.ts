import { rpc } from '../rpcBaseQuery';
import { EndpointBuilder, BaseQueryFn } from '@reduxjs/toolkit/query';
import { User, BoardWithCounts, ClientSubmission } from '@/app/types/globalTypes';

interface BoardClient {
     id: string;
     board_id: string;
     client_id: string;
     client_external_id?: string | null;
     assigned_by: string | null;
     can_delete_own: boolean;
     can_edit_after_submission: boolean;
     created_at: string;
     updated_at: string;
     client?: User;
}

interface RemoveClientResult {
     id: string;
     clientId?: string;
}

interface AssignClientPayload {
     boardId: string;
     clientExternalId: string;
     assignedBy?: string | null;
     can_delete_own?: boolean;
     can_edit_after_submission?: boolean;
}

interface UpdatePermissionsPayload {
     boardClientId: string;
     can_delete_own?: boolean;
     can_edit_after_submission?: boolean;
}

export const clientManagementEndpoints = (builder: EndpointBuilder<BaseQueryFn, string, string>) => ({
     getAllClients: builder.query<User[], void>({
          query: () => rpc('getAllClients', undefined),
          providesTags: [{ type: 'Client', id: 'LIST' }],
     }),

     assignClientToBoard: builder.mutation<BoardClient, AssignClientPayload>({
          query: (args) => rpc('assignClientToBoard', args),
          invalidatesTags: (_result, _error, { clientExternalId, boardId }) => [
               { type: 'ClientBoard', id: clientExternalId },
               { type: 'ClientBoard', id: 'LIST' },
               { type: 'BoardClient', id: 'LIST' },
               { type: 'BoardClient', id: boardId },
          ],
     }),

     getClientBoardAssignments: builder.query<{ id: string; board_id: string }[], string>({
          query: (args) => rpc('getClientBoardAssignments', args),
          providesTags: (result, _error, clientId) => [
               { type: 'ClientBoard', id: clientId },
               ...(result?.map(({ id }) => ({
                    type: 'ClientBoard' as const,
                    id,
               })) ?? []),
          ],
     }),

     removeClientFromBoard: builder.mutation<RemoveClientResult, { boardClientId: string }>({
          query: (args) => rpc('removeClientFromBoard', args),
          invalidatesTags: (result, _error, { boardClientId }) => {
               const tags: Array<{ type: 'ClientBoard' | 'BoardClient'; id: string }> = [
                    { type: 'ClientBoard', id: 'LIST' },
                    { type: 'BoardClient', id: 'LIST' },
                    { type: 'ClientBoard', id: boardClientId },
               ];

               if (result?.clientId) {
                    tags.push({ type: 'ClientBoard', id: result.clientId });
               }

               return tags;
          },
     }),

     getClientBoards: builder.query<string[], string>({
          query: (args) => rpc('getClientBoards', args),
          providesTags: (_result, _error, clientId) => [{ type: 'ClientBoard', id: clientId }],
     }),

     getBoardClients: builder.query<BoardClient[], string>({
          query: (args) => rpc('getBoardClients', args),
          providesTags: (result, _error, boardId) =>
               result
                    ? [
                           ...result.map((bc) => ({
                                type: 'BoardClient' as const,
                                id: bc.id,
                           })),
                           { type: 'BoardClient', id: boardId },
                      ]
                    : [{ type: 'BoardClient', id: boardId }],
     }),

     updateClientPermissions: builder.mutation<BoardClient, UpdatePermissionsPayload>({
          query: (args) => rpc('updateClientPermissions', args),
          invalidatesTags: (_result, _error, { boardClientId }) => [{ type: 'BoardClient', id: boardClientId }],
     }),

     getClientSubmissions: builder.query<ClientSubmission[], string>({
          query: (args) => rpc('getClientSubmissions', args),
          providesTags: (result) =>
               result ? [...result.map(({ submission_id }) => ({ type: 'Submission' as const, id: submission_id })), { type: 'Submission', id: 'LIST' }] : [{ type: 'Submission', id: 'LIST' }],
     }),

     getClientBoardsWithDetails: builder.query<BoardWithCounts[], string>({
          query: (args) => rpc('getClientBoardsWithDetails', args),
          providesTags: (result) =>
               result
                    ? [
                           ...result.map(({ id }) => ({
                                type: 'ClientBoard' as const,
                                id,
                           })),
                           { type: 'ClientBoard', id: 'LIST' },
                      ]
                    : [{ type: 'ClientBoard', id: 'LIST' }],
     }),
});
