/**
 * POST /api/invitations/:token/accept: joins the invitation's board.
 *
 * @module app/api/invitations/[token]/accept
 */

import { withUser } from '@/server/http/route';
import { acceptInvitation } from '@/server/services/invitations';

export const dynamic = 'force-dynamic';

/**
 * @param _request - Incoming request
 * @param route - Route params
 * @returns { success, boardId }
 */
export async function POST(_request: Request, { params }: { params: Promise<{ token: string }> }) {
     return withUser('invitations/accept', async ({ db, user }) => acceptInvitation(db, user, (await params).token));
}
