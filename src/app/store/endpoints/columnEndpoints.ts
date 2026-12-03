import { rpc } from '../rpcBaseQuery';
import { EndpointBuilder, BaseQueryFn } from '@reduxjs/toolkit/query/react';
import { Column } from '@/app/types/globalTypes';

export const columnEndpoints = (builder: EndpointBuilder<BaseQueryFn, string, string>) => ({
     addColumn: builder.mutation<Column, { board_id: string; title: string; order: number }>({
          query: (args) => rpc('addColumn', args),
          invalidatesTags: (_result, _error, { board_id }) => [{ type: 'Board', id: board_id }],
     }),

     removeColumn: builder.mutation<{ id: string }, { columnId: string }>({
          query: (args) => rpc('removeColumn', args),
          invalidatesTags: (_result, _error, { columnId }) => [{ type: 'Column', id: columnId }],
     }),

     updateColumnOrder: builder.mutation<{ id: string; order: number }, { columnId: string; order: number }>({
          query: (args) => rpc('updateColumnOrder', args),
          invalidatesTags: (_result, _error, { columnId }) => [
               { type: 'Column', id: columnId },
               { type: 'Board', id: 'LIST' },
          ],
     }),

     updateColumnTitle: builder.mutation<{ id: string; title: string }, { columnId: string; title: string }>({
          query: (args) => rpc('updateColumnTitle', args),
          invalidatesTags: (_result, _error, { columnId }) => [{ type: 'Column', id: columnId }],
     }),
});
