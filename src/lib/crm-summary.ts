/**
 * Numbers of the CRM summary.
 *
 * @module lib/crm-summary
 */
import { STAGE_ORDER, type CrmDeal, type CrmDealStage, type CrmExchangeRate } from '@/app/types/crmTypes';

/** Leads of one stage. */
export interface StageSummary {
     stage: CrmDealStage;
     count: number;
     /** Value in PLN. */
     value: number;
}

/** Summary of a set of leads. */
export interface CrmSummary {
     stages: StageSummary[];
     /** Leads that are neither won nor lost. */
     openCount: number;
     openValue: number;
     wonCount: number;
     /** Share of won among closed leads, 0-100; null before the first closed one. */
     winRate: number | null;
}

/**
 * @param value - Amount.
 * @param currency - Its currency.
 * @param rates - Exchange rates.
 * @returns The amount in PLN; unchanged when the rate is unknown.
 */
export function convertToPln(value: number, currency: string, rates: CrmExchangeRate[]): number {
     return value * (currency === 'PLN' ? 1 : (rates.find((r) => r.currency === currency)?.rate_to_pln ?? 1));
}

/**
 * @param deals - Leads.
 * @param rates - Exchange rates.
 * @returns Counts and values, per stage and in total.
 */
export function summarizeDeals(deals: Array<Pick<CrmDeal, 'stage' | 'value' | 'currency'>>, rates: CrmExchangeRate[]): CrmSummary {
     const stages = STAGE_ORDER.map((stage) => {
          const own = deals.filter((deal) => deal.stage === stage);
          return { stage, count: own.length, value: own.reduce((sum, deal) => sum + convertToPln(deal.value, deal.currency, rates), 0) };
     });
     const count = (stage: CrmDealStage) => stages.find((s) => s.stage === stage)?.count ?? 0;
     const open = stages.filter((s) => s.stage !== 'won' && s.stage !== 'lost');
     const closed = count('won') + count('lost');
     return {
          stages,
          openCount: open.reduce((sum, s) => sum + s.count, 0),
          openValue: open.reduce((sum, s) => sum + s.value, 0),
          wonCount: count('won'),
          winRate: closed ? (count('won') / closed) * 100 : null,
     };
}
