import { rpc } from '../rpcBaseQuery';
import { EndpointBuilder, BaseQueryFn } from '@reduxjs/toolkit/query';
import {
  ContactOutcome,
  ContactOutcomePrevious,
  ContactOutcomeResult,
  CrmCompany,
  CrmContact,
  CrmDeal,
  CrmDealPartner,
  CrmActivity,
  CrmExchangeRate,
  CrmDealContact,
  CrmDealStage,
} from '@/app/types/crmTypes';

export const crmEndpoints = (builder: EndpointBuilder<BaseQueryFn, string, string>) => ({
  // ---------------------------------------------------------------------------
  // Companies
  // ---------------------------------------------------------------------------

  getCrmCompanies: builder.query<CrmCompany[], void>({
    query: () => rpc('getCrmCompanies', undefined),
    providesTags: (result) =>
      result
        ? [
            ...result.map(({ id }) => ({ type: 'CrmCompany' as const, id })),
            { type: 'CrmCompany' as const, id: 'LIST' },
          ]
        : [{ type: 'CrmCompany' as const, id: 'LIST' }],
  }),

  getCrmCompanyById: builder.query<CrmCompany, string>({
    query: (args) => rpc('getCrmCompanyById', args),
    providesTags: (_result, _error, id) => [{ type: 'CrmCompany', id }],
  }),

  createCrmCompany: builder.mutation<CrmCompany, Omit<CrmCompany, 'id' | 'created_at' | 'updated_at' | 'contact_count' | 'deal_count'>>({
    query: (args) => rpc('createCrmCompany', args),
    invalidatesTags: () => [{ type: 'CrmCompany', id: 'LIST' }],
  }),

  updateCrmCompany: builder.mutation<CrmCompany, { id: string; data: Partial<CrmCompany> }>({
    query: (args) => rpc('updateCrmCompany', args),
    invalidatesTags: (_result, _error, { id }) => [
      { type: 'CrmCompany', id },
      { type: 'CrmCompany', id: 'LIST' },
    ],
  }),

  deleteCrmCompany: builder.mutation<{ id: string }, string>({
    query: (args) => rpc('deleteCrmCompany', args),
    invalidatesTags: () => [
      { type: 'CrmCompany', id: 'LIST' },
      { type: 'CrmDeal', id: 'LIST' },
    ],
  }),

  // ---------------------------------------------------------------------------
  // Contacts
  // ---------------------------------------------------------------------------

  getCrmContactsByCompany: builder.query<CrmContact[], string>({
    query: (args) => rpc('getCrmContactsByCompany', args),
    providesTags: (result, _error, companyId) =>
      result
        ? [
            ...result.map(({ id }) => ({ type: 'CrmContact' as const, id })),
            { type: 'CrmContact' as const, id: `COMPANY_${companyId}` },
          ]
        : [{ type: 'CrmContact' as const, id: `COMPANY_${companyId}` }],
  }),

  createCrmContact: builder.mutation<CrmContact, Omit<CrmContact, 'id' | 'created_at' | 'updated_at' | 'company'>>({
    query: (args) => rpc('createCrmContact', args),
    invalidatesTags: (_result, _error, { company_id }) => [
      { type: 'CrmContact', id: `COMPANY_${company_id}` },
      { type: 'CrmCompany', id: company_id },
    ],
  }),

  updateCrmContact: builder.mutation<CrmContact, { id: string; data: Partial<CrmContact> }>({
    query: (args) => rpc('updateCrmContact', args),
    invalidatesTags: (result) => {
      const tags: { type: 'CrmContact'; id: string }[] = [];
      if (result) {
        tags.push({ type: 'CrmContact', id: result.id });
        tags.push({ type: 'CrmContact', id: `COMPANY_${result.company_id}` });
      }
      return tags;
    },
  }),

  deleteCrmContact: builder.mutation<{ id: string }, { id: string; companyId: string }>({
    query: (args) => rpc('deleteCrmContact', args),
    invalidatesTags: (_result, _error, { companyId }) => [
      { type: 'CrmContact', id: `COMPANY_${companyId}` },
      { type: 'CrmCompany', id: companyId },
    ],
  }),

  // ---------------------------------------------------------------------------
  // Deals
  // ---------------------------------------------------------------------------

  getCrmDeals: builder.query<CrmDeal[], { stage?: CrmDealStage } | void>({
    query: (args) => rpc('getCrmDeals', args),
    providesTags: (result) =>
      result
        ? [
            ...result.map(({ id }) => ({ type: 'CrmDeal' as const, id })),
            { type: 'CrmDeal' as const, id: 'LIST' },
          ]
        : [{ type: 'CrmDeal' as const, id: 'LIST' }],
  }),

  getCrmDealById: builder.query<CrmDeal, string>({
    query: (args) => rpc('getCrmDealById', args),
    providesTags: (_result, _error, id) => [{ type: 'CrmDeal', id }],
  }),

  createCrmDeal: builder.mutation<CrmDeal, Omit<CrmDeal, 'id' | 'created_at' | 'updated_at' | 'company' | 'contact' | 'board_id'>>({
    query: (args) => rpc('createCrmDeal', args),
    invalidatesTags: () => [
      { type: 'CrmDeal', id: 'LIST' },
      { type: 'CrmCompany', id: 'LIST' },
    ],
  }),

  updateCrmDeal: builder.mutation<CrmDeal, { id: string; data: Partial<CrmDeal> }>({
    query: (args) => rpc('updateCrmDeal', args),
    invalidatesTags: (_result, _error, { id }) => [
      { type: 'CrmDeal', id },
      { type: 'CrmDeal', id: 'LIST' },
      { type: 'CrmCompany', id: 'LIST' },
    ],
  }),

  /** Records how a contact attempt ended and plans the next step. */
  logCrmContact: builder.mutation<ContactOutcomeResult, { dealId: string; outcome: ContactOutcome; nextStep?: string | null; nextStepAt?: string | null; note?: string | null }>({
    query: (args) => rpc('logCrmContact', args),
    invalidatesTags: (_result, _error, { dealId }) => [
      { type: 'CrmDeal', id: dealId },
      { type: 'CrmDeal', id: 'LIST' },
      { type: 'CrmActivity', id: `DEAL_${dealId}` },
    ],
  }),

  /** Takes back a contact outcome recorded by `logCrmContact`. */
  undoCrmContact: builder.mutation<CrmDeal, { dealId: string; activityId: string; previous: ContactOutcomePrevious }>({
    query: (args) => rpc('undoCrmContact', args),
    invalidatesTags: (_result, _error, { dealId }) => [
      { type: 'CrmDeal', id: dealId },
      { type: 'CrmDeal', id: 'LIST' },
      { type: 'CrmActivity', id: `DEAL_${dealId}` },
    ],
  }),

  deleteCrmDeal: builder.mutation<{ id: string }, string>({
    query: (args) => rpc('deleteCrmDeal', args),
    invalidatesTags: () => [
      { type: 'CrmDeal', id: 'LIST' },
      { type: 'CrmCompany', id: 'LIST' },
    ],
  }),

  // ---------------------------------------------------------------------------
  // Deal Partners
  // ---------------------------------------------------------------------------

  getCrmDealPartners: builder.query<CrmDealPartner[], string>({
    query: (args) => rpc('getCrmDealPartners', args),
    providesTags: (result, _error, dealId) =>
      result
        ? [
            ...result.map(({ id }) => ({ type: 'CrmDealPartner' as const, id })),
            { type: 'CrmDealPartner' as const, id: `DEAL_${dealId}` },
          ]
        : [{ type: 'CrmDealPartner' as const, id: `DEAL_${dealId}` }],
  }),

  addCrmDealPartner: builder.mutation<CrmDealPartner, { deal_id: string; company_id: string; contact_id?: string }>({
    query: (args) => rpc('addCrmDealPartner', args),
    invalidatesTags: (_result, _error, { deal_id }) => [
      { type: 'CrmDealPartner', id: `DEAL_${deal_id}` },
    ],
  }),

  removeCrmDealPartner: builder.mutation<{ id: string }, { id: string; dealId: string }>({
    query: (args) => rpc('removeCrmDealPartner', args),
    invalidatesTags: (_result, _error, { dealId }) => [
      { type: 'CrmDealPartner', id: `DEAL_${dealId}` },
    ],
  }),

  // ---------------------------------------------------------------------------
  // Activities
  // ---------------------------------------------------------------------------

  getCrmActivities: builder.query<CrmActivity[], { companyId?: string; dealId?: string }>({
    query: (args) => rpc('getCrmActivities', args),
    providesTags: (result, _error, { companyId, dealId }) => {
      const tags: { type: 'CrmActivity'; id: string }[] = [];
      if (result) {
        result.forEach(({ id }) => tags.push({ type: 'CrmActivity', id }));
      }
      if (companyId) tags.push({ type: 'CrmActivity', id: `COMPANY_${companyId}` });
      if (dealId) tags.push({ type: 'CrmActivity', id: `DEAL_${dealId}` });
      return tags;
    },
  }),

  createCrmActivity: builder.mutation<CrmActivity, Omit<CrmActivity, 'id' | 'created_at' | 'creator'>>({
    query: (args) => rpc('createCrmActivity', args),
    invalidatesTags: (_result, _error, { company_id, deal_id }) => {
      const tags: { type: 'CrmActivity'; id: string }[] = [
        { type: 'CrmActivity', id: `COMPANY_${company_id}` },
      ];
      if (deal_id) tags.push({ type: 'CrmActivity', id: `DEAL_${deal_id}` });
      return tags;
    },
  }),

  deleteCrmActivity: builder.mutation<{ id: string }, { id: string; companyId: string; dealId?: string }>({
    query: (args) => rpc('deleteCrmActivity', args),
    invalidatesTags: (_result, _error, { companyId, dealId }) => {
      const tags: { type: 'CrmActivity'; id: string }[] = [
        { type: 'CrmActivity', id: `COMPANY_${companyId}` },
      ];
      if (dealId) tags.push({ type: 'CrmActivity', id: `DEAL_${dealId}` });
      return tags;
    },
  }),

  // ---------------------------------------------------------------------------
  // Deal-Board Link
  // ---------------------------------------------------------------------------

  linkCrmDealToBoard: builder.mutation<{ deal_id: string; board_id: string }, { deal_id: string; board_id: string }>({
    query: (args) => rpc('linkCrmDealToBoard', args),
    invalidatesTags: (_result, _error, { deal_id }) => [
      { type: 'CrmDeal', id: deal_id },
      { type: 'CrmDeal', id: 'LIST' },
    ],
  }),

  // ---------------------------------------------------------------------------
  // Deal Contacts (many-to-many)
  // ---------------------------------------------------------------------------

  setCrmDealContacts: builder.mutation<CrmDealContact[], { dealId: string; contactIds: string[] }>({
    query: (args) => rpc('setCrmDealContacts', args),
    invalidatesTags: (_r, _e, { dealId }) => [
      { type: 'CrmDeal', id: dealId },
      { type: 'CrmDeal', id: 'LIST' },
    ],
  }),

  // ---------------------------------------------------------------------------
  // Exchange Rates
  // ---------------------------------------------------------------------------

  getCrmExchangeRates: builder.query<CrmExchangeRate[], void>({
    query: () => rpc('getCrmExchangeRates', undefined),
    providesTags: () => [{ type: 'CrmExchangeRate' as const, id: 'LIST' }],
  }),

  // ---------------------------------------------------------------------------
  // Deal Sources
  // ---------------------------------------------------------------------------

  getCrmDealSources: builder.query<{ id: string; name: string }[], void>({
    query: () => rpc('getCrmDealSources', undefined),
    providesTags: () => [{ type: 'CrmDealSource' as const, id: 'LIST' }],
  }),

  addCrmDealSource: builder.mutation<{ id: string; name: string }, string>({
    query: (args) => rpc('addCrmDealSource', args),
    invalidatesTags: [{ type: 'CrmDealSource', id: 'LIST' }],
  }),
});
