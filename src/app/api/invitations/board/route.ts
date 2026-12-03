/**
 * Pending invitations of a board: list (GET ?boardId) and cancel (DELETE ?invitationId).
 *
 * @module app/api/invitations/board
 */

import { withUser } from '@/server/http/route';
import { listBoardInvitations, cancelInvitation } from '@/server/services/invitations';

export const dynamic = 'force-dynamic';

/**
 * @param request - Incoming request
 * @returns Pending invitations
 */
export async function GET(request: Request) {
     return withUser('invitations/board', ({ db, user }) => listBoardInvitations(db, user, new URL(request.url).searchParams.get('boardId') ?? ''));
}

/**
 * @param request - Incoming request
 * @returns { success: true }
 */
export async function DELETE(request: Request) {
     return withUser('invitations/board', ({ db, user }) => cancelInvitation(db, user, new URL(request.url).searchParams.get('invitationId') ?? ''));
}
