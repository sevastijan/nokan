/**
 * Client endpoints of the invoicing module (NG-50), injected into the main API
 * slice so the module stays in its own file.
 *
 * @module app/store/invoicingApi
 */

import { apiSlice } from './apiSlice';
import { rpc } from './rpcBaseQuery';
import type { InvoiceSeller, InvoiceSellerInput, InvoiceSeries, InvoiceSeriesInput } from '@/app/types/invoicingTypes';

const api = apiSlice.enhanceEndpoints({ addTagTypes: ['InvoicingAccess', 'InvoiceSeller', 'InvoiceSeries'] }).injectEndpoints({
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
} = api;
