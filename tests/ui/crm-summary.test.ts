/**
 * Numbers of the CRM summary.
 *
 * @module tests/ui/crm-summary
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeDeals } from '@/lib/crm-summary';

const deal = (stage: string, value: number, currency = 'PLN') => ({ stage, value, currency }) as any;

test('open leads, converted value and win rate', () => {
     const s = summarizeDeals([deal('lead', 100), deal('proposal', 10, 'EUR'), deal('won', 500), deal('lost', 300)], [{ currency: 'EUR', rate_to_pln: 4 }] as any);
     assert.deepEqual([s.openCount, s.openValue, s.wonCount, s.winRate], [2, 140, 1, 50]);
     assert.equal(s.stages.find((x) => x.stage === 'proposal')?.value, 40);
     assert.equal(summarizeDeals([deal('lead', 1)], []).winRate, null);
});
