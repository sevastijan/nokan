/**
 * GET /api/outreach/google/start?workspaceId=: starts connecting a Gmail
 * mailbox to an outreach space. Space admins only.
 *
 * @module app/api/outreach/google/start
 */

import { NextRequest, NextResponse } from 'next/server';
import { withUser } from '@/server/http/route';
import { createState } from '@/server/http/signedState';
import { RpcError } from '@/server/rpc/errors';
import { assertOutreachRole } from '@/server/outreach/access';
import { getGoogleClient } from '@/server/outreach/googleConfig';
import { GMAIL_SCOPES } from '@/server/outreach/drivers/gmail';
import { getAppUrl } from '@/app/lib/oauth/config';

export const dynamic = 'force-dynamic';

/**
 * @param request - Incoming request.
 * @returns Redirect to Google's consent screen.
 */
export async function GET(request: NextRequest) {
     return withUser('outreach/google/start', async ({ db, user }) => {
          const workspaceId = request.nextUrl.searchParams.get('workspaceId') ?? '';
          await assertOutreachRole(db, user, workspaceId, 'admin');
          const client = await getGoogleClient(db);
          if (!client) throw new RpcError(409, 'Najpierw wklej dane klienta Google OAuth w ustawieniach Outreach');
          const params = new URLSearchParams({
               client_id: client.clientId,
               redirect_uri: `${getAppUrl()}/api/outreach/google/callback`,
               response_type: 'code',
               scope: GMAIL_SCOPES.join(' '),
               access_type: 'offline',
               prompt: 'consent select_account',
               include_granted_scopes: 'true',
               state: createState({ workspaceId, userId: user.id }),
          });
          return NextResponse.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
     });
}
