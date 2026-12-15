/**
 * Client endpoints of the invoicing module (NG-50), injected into the main API
 * slice so the module stays in its own file.
 *
 * @module app/store/invoicingApi
 */

import { apiSlice } from './apiSlice';
import { rpc } from './rpcBaseQuery';
import type { InvoiceDetail, InvoiceDraftInput, InvoiceKind, InvoiceKsefStatus, InvoiceSeller, InvoiceSellerInput, InvoiceSeries, InvoiceSeriesInput, InvoiceStatus, InvoiceSummary } from '@/app/types/invoicingTypes';

/** Filters of the invoice list. */
export interface InvoiceListFilter {
     status?: InvoiceStatus;
     kind?: InvoiceKind;
     ksef_status?: InvoiceKsefStatus;
     q?: string;
}

const api = apiSlice.enhanceEndpoints({ addTagTypes: ['InvoicingAccess', 'InvoiceSeller', 'InvoiceSeries', 'Invoice'] }).injectEndpoints({
     endpoints: (builder) => ({
          getInvoicingAccess: builder.query<{ allowed: boolean }, void>({
               query: () => rpc('getInvoicingAccess', undefined),
               providesTags: ['InvoicingAccess'],
          }),

          getInvoiceSeller: builder.query<InvoiceSeller | null, void>({
               query: () => rpc('getInvoiceSeller', undefined),
               providesTags: ['InvoiceSeller'],
          }),

          saveInvoiceSeller: builder.mutation<InvoiceSeller, InvoiceSellerInput>({
               query: (args) => rpc('saveInvoiceSeller', args),
               invalidatesTags: ['InvoiceSeller', 'InvoiceSeries'],
          }),

          setInvoiceKsefToken: builder.mutation<InvoiceSeller, { token: string }>({
               query: (args) => rpc('setInvoiceKsefToken', args),
               invalidatesTags: ['InvoiceSeller'],
          }),

          clearInvoiceKsefToken: builder.mutation<InvoiceSeller, void>({
               query: () => rpc('clearInvoiceKsefToken', undefined),
               invalidatesTags: ['InvoiceSeller'],
          }),

          getInvoiceSeries: builder.query<InvoiceSeries[], void>({
               query: () => rpc('getInvoiceSeries', undefined),
               providesTags: ['InvoiceSeries'],
          }),

          createInvoiceSeries: builder.mutation<InvoiceSeries, InvoiceSeriesInput>({
               query: (args) => rpc('createInvoiceSeries', args),
               invalidatesTags: ['InvoiceSeries'],
          }),

          updateInvoiceSeries: builder.mutation<InvoiceSeries, { id: string; data: Partial<InvoiceSeriesInput> }>({
               query: (args) => rpc('updateInvoiceSeries', args),
               invalidatesTags: ['InvoiceSeries'],
          }),

          deleteInvoiceSeries: builder.mutation<{ id: string }, string>({
               query: (id) => rpc('deleteInvoiceSeries', id),
               invalidatesTags: ['InvoiceSeries'],
          }),

          listInvoices: builder.query<InvoiceSummary[], InvoiceListFilter | undefined>({
               query: (filter) => rpc('listInvoices', filter),
               providesTags: [{ type: 'Invoice', id: 'LIST' }],
          }),

          getInvoice: builder.query<InvoiceDetail, string>({
               query: (id) => rpc('getInvoice', id),
               providesTags: (_r, _e, id) => [{ type: 'Invoice', id }],
          }),

          createInvoiceDraft: builder.mutation<InvoiceDetail, InvoiceDraftInput>({
               query: (args) => rpc('createInvoiceDraft', args),
               invalidatesTags: [{ type: 'Invoice', id: 'LIST' }],
          }),

          updateInvoiceDraft: builder.mutation<InvoiceDetail, { id: string; data: InvoiceDraftInput }>({
               query: (args) => rpc('updateInvoiceDraft', args),
               invalidatesTags: (_r, _e, { id }) => [{ type: 'Invoice', id }, { type: 'Invoice', id: 'LIST' }],
          }),

          deleteInvoiceDraft: builder.mutation<{ id: string }, string>({
               query: (id) => rpc('deleteInvoiceDraft', id),
               invalidatesTags: [{ type: 'Invoice', id: 'LIST' }],
          }),

          issueInvoice: builder.mutation<InvoiceDetail, string>({
               query: (id) => rpc('issueInvoice', id),
               invalidatesTags: (_r, _e, id) => [{ type: 'Invoice', id }, { type: 'Invoice', id: 'LIST' }, 'InvoiceSeries'],
          }),

          setInvoicePaid: builder.mutation<InvoiceDetail, { id: string; paid: boolean; paid_on?: string | null }>({
               query: (args) => rpc('setInvoicePaid', args),
               invalidatesTags: (_r, _e, { id }) => [{ type: 'Invoice', id }, { type: 'Invoice', id: 'LIST' }],
          }),

          retryInvoiceKsef: builder.mutation<InvoiceDetail, string>({
               query: (id) => rpc('retryInvoiceKsef', id),
               invalidatesTags: (_r, _e, id) => [{ type: 'Invoice', id }, { type: 'Invoice', id: 'LIST' }],
          }),

          getInvoiceKsefDocument: builder.mutation<{ fileName: string; content: string }, { id: string; document: 'xml' | 'upo' }>({
               query: (args) => rpc('getInvoiceKsefDocument', args),
          }),

          getInvoicePdf: builder.mutation<{ fileName: string; base64: string }, string>({
               query: (id) => rpc('getInvoicePdf', id),
          }),

          sendInvoiceEmail: builder.mutation<InvoiceDetail, { id: string; to?: string }>({
               query: (args) => rpc('sendInvoiceEmail', args),
               invalidatesTags: (_r, _e, args) => [{ type: 'Invoice', id: args.id }],
          }),
     }),
});

export const {
     useGetInvoicingAccessQuery,
     useGetInvoiceSellerQuery,
     useSaveInvoiceSellerMutation,
     useSetInvoiceKsefTokenMutation,
     useClearInvoiceKsefTokenMutation,
     useGetInvoiceSeriesQuery,
     useCreateInvoiceSeriesMutation,
     useUpdateInvoiceSeriesMutation,
     useDeleteInvoiceSeriesMutation,
     useListInvoicesQuery,
     useGetInvoiceQuery,
     useCreateInvoiceDraftMutation,
     useUpdateInvoiceDraftMutation,
     useDeleteInvoiceDraftMutation,
     useIssueInvoiceMutation,
     useSetInvoicePaidMutation,
     useRetryInvoiceKsefMutation,
     useGetInvoiceKsefDocumentMutation,
     useGetInvoicePdfMutation,
     useSendInvoiceEmailMutation,
} = api;
