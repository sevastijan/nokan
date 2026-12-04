/**
 * POST /api/crm/leads: lead intake from outside forms, authenticated by the
 * `x-api-key` header (keys managed in the CRM settings) or by an OAuth access
 * token of scope nokan:leads (apps connected by a workspace owner).
 *
 * @module app/api/crm/leads
 */

import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/server/db/client';
import { errorResponse } from '@/server/http/route';
import { createLead, isValidCrmKey } from '@/server/services/crmLeads';
import { authorizeLeadIntake } from '@/app/lib/public-api/leads-auth';
import { getOAuthService } from '@/app/lib/oauth/prisma-store';
import { userIsWorkspaceOwner } from '@/app/lib/oauth/crm-access';

export const dynamic = 'force-dynamic';

/**
 * @param request - JSON LeadPayload
 * @returns 201 { success, deal_id, company_id, contact_id }
 */
export async function POST(request: NextRequest) {
     try {
          const db = getDb();
          const auth = await authorizeLeadIntake(
               { apiKey: request.headers.get('x-api-key'), authorization: request.headers.get('authorization') },
               { isValidApiKey: (key) => isValidCrmKey(db, key), resolveAccessToken: (token) => getOAuthService().resolveAccessToken(token), isOwner: userIsWorkspaceOwner }
          );
          if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });
          const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
          return NextResponse.json(await createLead(db, body), { status: 201 });
     } catch (err) {
          return errorResponse(err, 'crm/leads');
     }
}
