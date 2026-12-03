import { rpc } from '../rpcBaseQuery';
import { EndpointBuilder, BaseQueryFn } from '@reduxjs/toolkit/query';
import { Board } from '@/app/types/globalTypes';

interface TemplateColumn {
     title: string;
     order: number;
     tasks: { title: string; description?: string | null }[];
}

interface Template {
     id: string;
     name: string;
     description?: string | null;
     created_at?: string;
}

interface TemplateColumnData {
     id: string;
     title: string;
     order: number;
     template_id: string;
}

export const templateEndpoints = (builder: EndpointBuilder<BaseQueryFn, string, string>) => ({
     addBoardTemplate: builder.mutation<
          Template & { template_columns: (TemplateColumnData & { tasks: { title: string; description?: string | null }[] })[] },
          {
               name: string;
               description?: string | null;
               columns: TemplateColumn[];
          }
     >({
          query: (args) => rpc('addBoardTemplate', args),
          invalidatesTags: () => [{ type: 'Board', id: 'TEMPLATE-LIST' }],
     }),

     createBoardFromTemplate: builder.mutation<Board, { title: string; templateId: string; user_id: string; memberIds?: string[] }>({
          query: (args) => rpc('createBoardFromTemplate', args),
          invalidatesTags: () => [{ type: 'Board', id: 'LIST' }],
     }),
});
