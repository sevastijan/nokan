/**
 * POST /api/invitations/send: invites an e-mail address to a board.
 *
 * @module app/api/invitations/send
 */

import { withUser } from '@/server/http/route';
import { sendInvitation } from '@/server/services/invitations';

export const dynamic = 'force-dynamic';

/**
 * @param request - JSON { boardId, email, role? }
 * @returns { success, emailSent, emailError?, inviteUrl, invitation }
 */
export async function POST(request: Request) {
     return withUser('invitations/send', async ({ db, user }) => sendInvitation(db, user, (await request.json().catch(() => ({}))) as Record<string, unknown>));
}
