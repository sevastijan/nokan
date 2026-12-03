import { rpc } from '../rpcBaseQuery';
import { EndpointBuilder, BaseQueryFn } from '@reduxjs/toolkit/query';
import type { WikiPage } from '@/app/types/wikiTypes';

export const wikiEndpoints = (builder: EndpointBuilder<BaseQueryFn, string, string>) => ({

  getWikiPages: builder.query<WikiPage[], void>({
    query: () => rpc('getWikiPages', undefined),
    providesTags: (result) =>
      result
        ? [...result.map((p) => ({ type: 'WikiPage' as const, id: p.id })), { type: 'WikiPage' as const, id: 'LIST' }]
        : [{ type: 'WikiPage' as const, id: 'LIST' }],
  }),

  getWikiBoardPages: builder.query<WikiPage[], string>({
    query: (args) => rpc('getWikiBoardPages', args),
    providesTags: (_result, _error, boardId) => [{ type: 'WikiPage' as const, id: 'BOARD_' + boardId }],
  }),

  getWikiPageById: builder.query<WikiPage, string>({
    query: (args) => rpc('getWikiPageById', args),
    providesTags: (_r, _e, id) => [{ type: 'WikiPage' as const, id }],
  }),

  createWikiPage: builder.mutation<WikiPage, { title?: string; parent_id?: string | null; icon?: string; created_by?: string }>({
    query: (args) => rpc('createWikiPage', args),
    invalidatesTags: [{ type: 'WikiPage', id: 'LIST' }],
  }),

  createWikiBoardPage: builder.mutation<WikiPage, { title?: string; parent_id?: string | null; icon?: string; created_by?: string; board_id: string }>({
    query: (args) => rpc('createWikiBoardPage', args),
    invalidatesTags: (_r, _e, { board_id }) => [
      { type: 'WikiPage', id: 'BOARD_' + board_id },
      { type: 'WikiPage', id: 'LIST' },
    ],
  }),

  updateWikiPage: builder.mutation<WikiPage, { id: string; data: Partial<WikiPage> }>({
    query: (args) => rpc('updateWikiPage', args),
    invalidatesTags: (_r, _e, { id }) => [{ type: 'WikiPage', id }, { type: 'WikiPage', id: 'LIST' }],
  }),

  deleteWikiPage: builder.mutation<void, string>({
    query: (args) => rpc('deleteWikiPage', args),
    invalidatesTags: [{ type: 'WikiPage', id: 'LIST' }],
  }),

  reorderWikiPages: builder.mutation<void, { pages: { id: string; parent_id: string | null; sort_order: number }[] }>({
    query: (args) => rpc('reorderWikiPages', args),
    invalidatesTags: [{ type: 'WikiPage', id: 'LIST' }],
  }),
});
