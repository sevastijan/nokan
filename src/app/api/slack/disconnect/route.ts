/**
 * DELETE /api/slack/disconnect?boardId=: removes a board's Slack integration. Owners only.
 *
 * @module app/api/slack/disconnect
 */

import { NextRequest } from 'next/server';
import { withUser } from '@/server/http/route';
import { isOwner } from '@/server/auth/current-user';
import { badRequest, forbidden } from '@/server/rpc/errors';

export const dynamic = 'force-dynamic';

/**
 * @param request - Incoming request
 * @returns { success: true }
 */
export async function DELETE(request: NextRequest) {
     return withUser('slack/disconnect', async ({ db, user }) => {
          if (!isOwner(user)) throw forbidden();
          const boardId = request.nextUrl.searchParams.get('boardId');
          if (!boardId) throw badRequest('Missing boardId');
          await db.slack_integrations.deleteMany({ where: { board_id: boardId } });
          return { success: true };
     });
}
