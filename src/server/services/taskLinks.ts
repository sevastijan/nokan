/**
 * Task links built on the server (notifications, e-mail, Slack): looks up the
 * task key so outgoing links use the short `/t/<key>` address.
 *
 * @module server/services/taskLinks
 */

import type { Db } from '@/server/db/client';
import { formatTaskKey } from '@/lib/task-key';
import { taskPath } from '@/lib/task-url';

/**
 * Loads the key of a task, e.g. `NG-12`.
 *
 * @param db - Prisma client.
 * @param taskId - Task id.
 * @returns Task key, or null when the task does not exist or has no key.
 */
export async function loadTaskKey(db: Db, taskId: string): Promise<string | null> {
     const row = await db.tasks.findUnique({ where: { id: taskId }, select: { number: true, boards: { select: { key: true } } } });
     return formatTaskKey(row?.boards?.key, row?.number);
}

/**
 * Path of a task's page: short `/t/<key>` when the task has a key, otherwise the
 * board-scoped address. A failed lookup falls back to the id, so a link is never lost.
 *
 * @param db - Prisma client.
 * @param boardId - Board the task belongs to.
 * @param taskId - Task id.
 * @returns Path such as `/t/NG-12`.
 */
export async function resolveTaskPath(db: Db, boardId: string, taskId: string): Promise<string> {
     const key = await loadTaskKey(db, taskId).catch(() => null);
     return taskPath(boardId, key ?? taskId);
}
