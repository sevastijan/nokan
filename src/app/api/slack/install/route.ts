/**
 * GET /api/slack/install?boardId=: starts the Slack app install for a board. Owners only.
 *
 * @module app/api/slack/install
 */

import { NextRequest, NextResponse } from 'next/server';
import { withUser } from '@/server/http/route';
import { isOwner } from '@/server/auth/current-user';
import { createState } from '@/server/http/signedState';
import { RpcError, badRequest, forbidden } from '@/server/rpc/errors';
import { getAppUrl } from '@/app/lib/oauth/config';

export const dynamic = 'force-dynamic';

/**
 * @param request - Incoming request
 * @returns Redirect to Slack's consent screen
 */
export async function GET(request: NextRequest) {
     return withUser('slack/install', async ({ db, user }) => {
          if (!isOwner(user)) throw forbidden();
          const boardId = request.nextUrl.searchParams.get('boardId');
          if (!boardId) throw badRequest('Missing boardId');
          const setting = await db.app_settings.findUnique({ where: { key: 'slack_client_id' } });
          if (!setting?.value) throw new RpcError(500, 'Slack App not configured');

          const params = new URLSearchParams({
               client_id: setting.value,
               scope: 'chat:write,channels:read,groups:read,incoming-webhook',
               redirect_uri: `${getAppUrl()}/api/slack/callback`,
               state: createState({ boardId, userId: user.id }),
          });
          return NextResponse.redirect(`https://slack.com/oauth/v2/authorize?${params}`);
     });
}
