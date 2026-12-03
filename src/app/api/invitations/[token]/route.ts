/**
 * GET /api/invitations/:token: invitation status for the invite page (public).
 *
 * @module app/api/invitations/[token]
 */

import { getDb } from '@/server/db/client';
import { errorResponse } from '@/server/http/route';
import { describeInvitation } from '@/server/services/invitations';

export const dynamic = 'force-dynamic';

/**
 * @param _request - Incoming request
 * @param route - Route params
 * @returns Status and, when pending, board and inviter names
 */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
     try {
          const { token } = await params;
          return Response.json(await describeInvitation(getDb(), token));
     } catch (err) {
          return errorResponse(err, 'invitations/token');
     }
}
