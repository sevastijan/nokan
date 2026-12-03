/**
 * GET /api/slack/integration?boardId=: the board's Slack integration without
 * its access token, or { integration: null }. Needs access to the board.
 *
 * @module app/api/slack/integration
 */

import { NextRequest } from 'next/server';
import { withUser } from '@/server/http/route';
import { assertBoardAccess } from '@/server/auth/access';
import { badRequest } from '@/server/rpc/errors';
import { serialize } from '@/server/db/serialize';

export const dynamic = 'force-dynamic';

/** Columns safe to send to the browser; the bot access token never leaves the server. */
const PUBLIC_COLUMNS = { id: true, board_id: true, channel_id: true, channel_name: true, workspace_name: true, team_id: true, created_by: true, active: true, created_at: true } as const;

/**
 * @param request - Incoming request
 * @returns { integration }
 */
export async function GET(request: NextRequest) {
     return withUser('slack/integration', async ({ db, user }) => {
          const boardId = request.nextUrl.searchParams.get('boardId');
          if (!boardId) throw badRequest('Missing boardId');
          await assertBoardAccess(db, user, boardId);
          const row = await db.slack_integrations.findUnique({ where: { board_id: boardId }, select: PUBLIC_COLUMNS });
          return { integration: row ? serialize('slack_integrations', row) : null };
     });
}
