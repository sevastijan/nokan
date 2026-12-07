/**
 * Server-side Slack notification for a task change. Shared by the
 * `/api/slack/send` route (UI changes), the MCP server and the public API,
 * so a change notifies Slack the same way whichever path made it.
 *
 * @module lib/slack/sendSlackNotification
 */

import type { Db } from '@/server/db/client';
import { buildSlackMessage } from '@/app/lib/slack/messageBuilder';
import { stripHtml } from '@/app/lib/slackNotification';
import type { SlackNotificationPayload } from '@/app/types/slackTypes';
import { resolveTaskPath } from '@/server/services/taskLinks';

/** Outcome of a notification attempt. */
export type SlackSendResult =
     | { sent: true }
     | { sent: false; reason: 'no_integration' | 'slack_error' | 'deactivated' };

/** Slack Web API errors that mean the stored token no longer works. */
const DEAD_TOKEN_ERRORS = new Set(['token_revoked', 'invalid_auth', 'account_inactive']);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Public base URL used in task links. */
const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || 'https://nokan.nkdlab.space').replace(/\/+$/, '');

/**
 * Resolves `changedBy` to a display name: a user id becomes the user's name,
 * any other value (an e-mail, "API") is used as is.
 *
 * @param db - Prisma client
 * @param changedBy - User id or free-text author
 * @returns Display name
 */
async function resolveAuthor(db: Db, changedBy: string): Promise<string> {
     if (!UUID_RE.test(changedBy)) return changedBy || 'Ktoś';
     const user = await db.users.findUnique({ where: { id: changedBy }, select: { name: true, custom_name: true } });
     return user?.custom_name || user?.name || 'Ktoś';
}

/**
 * Posts a task change to the board's Slack channel, when the board has an
 * active Slack integration. A revoked token deactivates the integration.
 *
 * @param db - Prisma client
 * @param payload - Change to announce
 * @param fetchImpl - HTTP client, injectable for tests
 * @returns Whether the message was sent, and why not
 * @example await sendSlackNotification(db, { boardId, taskId, taskTitle, changeType: 'comment', changedBy: userId, details: 'Gotowe' })
 */
export async function sendSlackNotification(
     db: Db,
     payload: SlackNotificationPayload,
     fetchImpl: typeof fetch = fetch
): Promise<SlackSendResult> {
     const integration = await db.slack_integrations.findFirst({
          where: { board_id: payload.boardId, active: true },
          select: { id: true, access_token: true, channel_id: true },
     });
     if (!integration) return { sent: false, reason: 'no_integration' };

     const [board, author, path] = await Promise.all([
          db.boards.findUnique({ where: { id: payload.boardId }, select: { title: true } }),
          resolveAuthor(db, payload.changedBy),
          resolveTaskPath(db, payload.boardId, payload.taskId),
     ]);

     const message = buildSlackMessage({
          taskTitle: payload.taskTitle,
          taskUrl: `${APP_URL}${path}`,
          changeType: payload.changeType,
          changedBy: author,
          boardName: board?.title || 'Board',
          details: payload.details ? stripHtml(payload.details) : payload.details,
     });

     const response = await fetchImpl('https://slack.com/api/chat.postMessage', {
          method: 'POST',
          headers: { Authorization: `Bearer ${integration.access_token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ channel: integration.channel_id, ...message }),
     });
     const result = (await response.json()) as { ok: boolean; error?: string };
     if (result.ok) return { sent: true };

     console.error('[slack] chat.postMessage failed:', result.error);
     if (result.error && DEAD_TOKEN_ERRORS.has(result.error)) {
          await db.slack_integrations.update({ where: { id: integration.id }, data: { active: false } });
          return { sent: false, reason: 'deactivated' };
     }
     return { sent: false, reason: 'slack_error' };
}

/**
 * Fire-and-report variant for callers that must not fail when Slack does:
 * errors are logged and swallowed.
 *
 * @param db - Prisma client
 * @param payload - Change to announce
 */
export async function notifySlackSafely(db: Db, payload: SlackNotificationPayload): Promise<void> {
     try {
          await sendSlackNotification(db, payload);
     } catch (err) {
          console.error('[slack] notification failed', { taskId: payload.taskId, err });
     }
}
