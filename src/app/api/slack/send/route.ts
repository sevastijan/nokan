/**
 * POST /api/slack/send: posts a task change made in the UI to the board's
 * Slack channel. The caller must have access to the task; the author is
 * always the caller. Sending lives in `sendSlackNotification`, shared with
 * MCP and the public API.
 *
 * @module app/api/slack/send
 */

import { NextRequest } from 'next/server';
import { withUser } from '@/server/http/route';
import { assertTaskAccess } from '@/server/auth/access';
import { badRequest } from '@/server/rpc/errors';
import { sendSlackNotification } from '@/app/lib/slack/sendSlackNotification';
import type { SlackNotificationPayload } from '@/app/types/slackTypes';

export const dynamic = 'force-dynamic';

/**
 * @param req - JSON body: SlackNotificationPayload
 * @returns `{ success, skipped?, reason?, deactivated? }`
 */
export async function POST(req: NextRequest) {
     return withUser('slack/send', async ({ db, user }) => {
          const body = (await req.json().catch(() => ({}))) as Partial<SlackNotificationPayload>;
          const { taskId, changeType } = body;
          if (!taskId || !changeType) throw badRequest('Missing required fields');
          const boardId = await assertTaskAccess(db, user, taskId);
          const task = await db.tasks.findUnique({ where: { id: taskId }, select: { title: true } });

          const result = await sendSlackNotification(db, {
               ...(body as SlackNotificationPayload),
               boardId,
               taskTitle: task?.title ?? body.taskTitle ?? '',
               changedBy: user.id,
          });
          if (result.sent) return { success: true };
          if (result.reason === 'no_integration') return { success: true, skipped: true, reason: 'no_integration' };
          if (result.reason === 'deactivated') return { success: false, deactivated: true };
          return { success: false };
     });
}
