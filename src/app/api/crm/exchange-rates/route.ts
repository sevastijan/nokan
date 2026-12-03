/**
 * GET /api/crm/exchange-rates: EUR and USD in PLN (NBP), cached for 24 hours.
 *
 * @module app/api/crm/exchange-rates
 */

import { NextResponse } from 'next/server';
import { withUser } from '@/server/http/route';
import { exchangeRates } from '@/server/services/crmLeads';

export const dynamic = 'force-dynamic';

/**
 * @returns Rates, or [] with 500 when NBP is unreachable and nothing is cached
 */
export async function GET() {
     return withUser('crm/exchange-rates', async ({ db }) => {
          try {
               return await exchangeRates(db);
          } catch (err) {
               console.error('[crm/exchange-rates] failed:', err);
               return NextResponse.json([], { status: 500 });
          }
     });
}
