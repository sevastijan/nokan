/**
 * GET /api/slack/callback: Slack's redirect after the app install. The signed
 * state carries the board and the owner who started the install; the same
 * owner must still be signed in.
 *
 * @module app/api/slack/callback
 */

import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/server/db/client';
import { getCurrentUser, isOwner } from '@/server/auth/current-user';
import { readState } from '@/server/http/signedState';
import { getAppUrl } from '@/app/lib/oauth/config';

export const dynamic = 'force-dynamic';

/** Fields of Slack's oauth.v2.access answer that we use. */
interface SlackOAuthResponse {
     ok: boolean;
     error?: string;
     access_token?: string;
     team?: { id?: string; name?: string };
     incoming_webhook?: { channel_id?: string; channel?: string };
}

/**
 * Exchanges the code with Slack.
 *
 * @param code - Authorization code
 * @param clientId - Slack app client id
 * @param clientSecret - Slack app client secret
 * @returns Slack's answer
 */
async function exchangeCode(code: string, clientId: string, clientSecret: string): Promise<SlackOAuthResponse> {
     const res = await fetch('https://slack.com/api/oauth.v2.access', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: `${getAppUrl()}/api/slack/callback` }),
     });
     return (await res.json()) as SlackOAuthResponse;
}

/**
 * @param request - Incoming request (?code=&state=)
 * @returns Redirect back to the board with ?slack=connected|error
 */
export async function GET(request: NextRequest) {
     const appUrl = getAppUrl();
     const params = request.nextUrl.searchParams;
     const state = readState<{ boardId: string; userId: string }>(params.get('state'));
     const code = params.get('code');
     if (!state || !code) return NextResponse.redirect(`${appUrl}/dashboard?slack=error`);
     const back = (result: 'connected' | 'error') => NextResponse.redirect(`${appUrl}/board/${encodeURIComponent(state.boardId)}?slack=${result}`);

     try {
          const user = await getCurrentUser();
          if (!user || user.id !== state.userId || !isOwner(user)) return back('error');

          const db = getDb();
          const settings = await db.app_settings.findMany({ where: { key: { in: ['slack_client_id', 'slack_client_secret'] } } });
          const clientId = settings.find((s) => s.key === 'slack_client_id')?.value;
          const clientSecret = settings.find((s) => s.key === 'slack_client_secret')?.value;
          if (!clientId || !clientSecret) {
               console.error('[slack/callback] Missing Slack credentials in app_settings');
               return back('error');
          }

          const data = await exchangeCode(code, clientId, clientSecret);
          if (!data.ok || !data.access_token) {
               console.error('[slack/callback] OAuth error:', data.error);
               return back('error');
          }

          const fields = {
               channel_id: data.incoming_webhook?.channel_id || 'pending',
               channel_name: data.incoming_webhook?.channel ?? null,
               workspace_name: data.team?.name ?? null,
               team_id: data.team?.id ?? null,
               access_token: data.access_token,
               active: true,
               created_by: user.id,
          };
          await db.slack_integrations.upsert({ where: { board_id: state.boardId }, update: fields, create: { board_id: state.boardId, ...fields } });
          return back('connected');
     } catch (error) {
          console.error('[slack/callback] error:', error);
          return back('error');
     }
}
