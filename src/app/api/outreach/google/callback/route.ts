/**
 * GET /api/outreach/google/callback: Google's redirect after the consent. The
 * signed state carries the space and the admin who started; the same person
 * must still be signed in and still be an admin of the space.
 *
 * @module app/api/outreach/google/callback
 */

import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/server/db/client';
import { getCurrentUser } from '@/server/auth/current-user';
import { readState } from '@/server/http/signedState';
import { assertOutreachRole } from '@/server/outreach/access';
import { getGoogleClient } from '@/server/outreach/googleConfig';
import { connectGmailMailbox } from '@/server/outreach/mailboxes';
import { getAppUrl } from '@/app/lib/oauth/config';

export const dynamic = 'force-dynamic';

/**
 * @param request - Incoming request (?code=&state= or ?error=).
 * @returns Redirect back to the space's mailbox tab with ?mailbox=connected|error.
 */
export async function GET(request: NextRequest) {
     const appUrl = getAppUrl();
     const params = request.nextUrl.searchParams;
     const state = readState<{ workspaceId: string; userId: string }>(params.get('state'));
     if (!state) return NextResponse.redirect(`${appUrl}/outreach?mailbox=error`);
     const back = (result: string, message?: string) => {
          const qs = new URLSearchParams({ tab: 'mailboxes', mailbox: result });
          if (message) qs.set('message', message.slice(0, 300));
          return NextResponse.redirect(`${appUrl}/outreach/${encodeURIComponent(state.workspaceId)}?${qs}`);
     };
     const code = params.get('code');
     if (!code) return back('error', params.get('error') === 'access_denied' ? 'Anulowano zgodę Google' : 'Google nie zwrócił kodu');

     try {
          const user = await getCurrentUser();
          if (!user || user.id !== state.userId) return back('error', 'Zaloguj się na to samo konto Nokana');
          const db = getDb();
          await assertOutreachRole(db, user, state.workspaceId, 'admin');
          const client = await getGoogleClient(db);
          if (!client) return back('error', 'Brak klienta Google OAuth');
          const result = await connectGmailMailbox(db, { workspaceId: state.workspaceId, userId: user.id, code, redirectUri: `${appUrl}/api/outreach/google/callback`, client });
          return back(result.domain.ok ? 'connected' : 'dns', result.domain.problems.join(' '));
     } catch (err) {
          console.error('[outreach/google/callback]', err);
          return back('error', err instanceof Error ? err.message : 'Nie udało się podłączyć skrzynki');
     }
}
