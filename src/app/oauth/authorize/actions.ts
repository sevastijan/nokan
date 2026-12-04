'use server';

/**
 * Consent form handler of the MCP OAuth authorization screen.
 *
 * @module app/oauth/authorize/actions
 */

import { getServerSession } from 'next-auth/next';
import { redirect } from 'next/navigation';
import { authOptions } from '@/app/lib/auth';
import { decideAuthorization } from '@/app/lib/oauth/authorize';
import { getOAuthService } from '@/app/lib/oauth/prisma-store';
import { userCanAccessBoard } from '@/app/lib/oauth/board-access';
import { userIsWorkspaceOwner } from '@/app/lib/oauth/crm-access';

/**
 * Re-verifies the client, redirect URI and session server-side (form fields
 * are untrusted), then redirects to the registered redirect URI with a code
 * or `access_denied`.
 *
 * @param formData - Hidden request fields, `board_id` (scope nokan:tickets) and `decision` ("approve" | "deny")
 */
export async function decideConsent(formData: FormData): Promise<void> {
     const field = (name: string): string | undefined => {
          const value = formData.get(name);
          return typeof value === 'string' && value.length > 0 ? value : undefined;
     };
     const session = await getServerSession(authOptions);
     const userId = session?.user?.id ?? null;

     let target: string;
     try {
          target = await decideAuthorization(
               getOAuthService(),
               {
                    clientId: field('client_id') ?? '',
                    redirectUri: field('redirect_uri') ?? '',
                    codeChallenge: field('code_challenge') ?? '',
                    state: field('state'),
                    scope: field('scope'),
               },
               userId,
               formData.get('decision') === 'approve',
               { boardId: field('board_id'), canAccess: userCanAccessBoard },
               userIsWorkspaceOwner
          );
     } catch {
          // Untrusted client or redirect URI: never redirect to it.
          redirect('/oauth/authorize');
     }
     redirect(target);
}
