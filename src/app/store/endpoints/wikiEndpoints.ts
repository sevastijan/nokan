import { rpc } from '../rpcBaseQuery';
import { EndpointBuilder, BaseQueryFn } from '@reduxjs/toolkit/query';
import type { WikiComment, WikiPage } from '@/app/types/wikiTypes';
import type { ShareSettings, ShareSettingsInput } from '@/server/services/wikiShare';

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

  /** Pages of all wikis the user can open. */
  getAllWikiPages: builder.query<WikiPage[], void>({
    query: () => rpc('getAllWikiPages', undefined),
    providesTags: [{ type: 'WikiPage' as const, id: 'LIST' }],
  }),

  getWikiPageById: builder.query<WikiPage, string>({
    query: (args) => rpc('getWikiPageById', args),
    providesTags: (_r, _e, id) => [{ type: 'WikiPage' as const, id }],
    // Content saves do not refetch the open page, so a page opened again must
    // never come from a stale cache.
    keepUnusedDataFor: 0,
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
    // Autosaved content does not refetch anything (the editor already holds it);
    // a title or icon change refreshes the page, the lists and the board's tree.
    invalidatesTags: (result, _e, { id, data }) =>
      data.title === undefined && data.icon === undefined
        ? []
        : [
            { type: 'WikiPage', id },
            { type: 'WikiPage', id: 'LIST' },
            ...(result?.board_id ? [{ type: 'WikiPage' as const, id: 'BOARD_' + result.board_id }] : []),
          ],
  }),

  deleteWikiPage: builder.mutation<void, string>({
    query: (args) => rpc('deleteWikiPage', args),
    invalidatesTags: [{ type: 'WikiPage', id: 'LIST' }],
  }),

  reorderWikiPages: builder.mutation<void, { pages: { id: string; parent_id: string | null; sort_order: number }[] }>({
    query: (args) => rpc('reorderWikiPages', args),
    invalidatesTags: [{ type: 'WikiPage', id: 'LIST' }],
  }),

  getWikiComments: builder.query<WikiComment[], string>({
    query: (pageId) => rpc('getWikiComments', pageId),
    providesTags: (_r, _e, pageId) => [{ type: 'WikiPage' as const, id: 'COMMENTS_' + pageId }],
  }),

  createWikiComment: builder.mutation<WikiComment, { page_id: string; parent_id?: string | null; content: string; quote?: string | null; block_id?: string | null }>({
    query: (args) => rpc('createWikiComment', args),
    invalidatesTags: (_r, _e, { page_id }) => [{ type: 'WikiPage', id: 'COMMENTS_' + page_id }],
  }),

  deleteWikiComment: builder.mutation<null, { id: string; page_id: string }>({
    query: ({ id }) => rpc('deleteWikiComment', id),
    invalidatesTags: (_r, _e, { page_id }) => [{ type: 'WikiPage', id: 'COMMENTS_' + page_id }],
  }),

  resolveWikiThread: builder.mutation<null, { id: string; resolved: boolean; page_id: string }>({
    query: ({ id, resolved }) => rpc('resolveWikiThread', { id, resolved }),
    invalidatesTags: (_r, _e, { page_id }) => [{ type: 'WikiPage', id: 'COMMENTS_' + page_id }],
  }),

  getWikiShareSettings: builder.query<ShareSettings, string>({
    query: (id) => rpc('getWikiShareSettings', id),
    providesTags: (_r, _e, id) => [{ type: 'WikiPage' as const, id: 'SHARE_' + id }],
  }),

  setWikiPageSharing: builder.mutation<ShareSettings, ShareSettingsInput & { id: string }>({
    query: (args) => rpc('setWikiPageSharing', args),
    invalidatesTags: (_r, _e, { id }) => [{ type: 'WikiPage', id }, { type: 'WikiPage', id: 'SHARE_' + id }],
  }),

  sendWikiShareLink: builder.mutation<{ sent: string[]; failed: string[] }, { id: string; emails: string[]; note?: string | null }>({
    query: (args) => rpc('sendWikiShareLink', args),
    invalidatesTags: (_r, _e, { id }) => [{ type: 'WikiPage', id: 'SHARE_' + id }],
  }),
});
