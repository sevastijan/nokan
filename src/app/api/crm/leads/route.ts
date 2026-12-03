/**
 * POST /api/crm/leads: lead intake from outside forms, authenticated by the
 * `x-api-key` header (keys managed in the CRM settings).
 *
 * @module app/api/crm/leads
 */

import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/server/db/client';
import { errorResponse } from '@/server/http/route';
import { createLead, isValidCrmKey } from '@/server/services/crmLeads';

export const dynamic = 'force-dynamic';

/**
 * @param request - JSON LeadPayload
 * @returns 201 { success, deal_id, company_id, contact_id }
 */
export async function POST(request: NextRequest) {
     try {
          const db = getDb();
          if (!(await isValidCrmKey(db, request.headers.get('x-api-key')))) return NextResponse.json({ error: 'Invalid or missing API key' }, { status: 401 });
          const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
          return NextResponse.json(await createLead(db, body), { status: 201 });
     } catch (err) {
          return errorResponse(err, 'crm/leads');
     }
}
