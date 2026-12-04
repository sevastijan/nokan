/**
 * Rejecting a task that waits for approval: it goes back to work, its result link is
 * withdrawn and a rejection comment records why. Agents find rejections through the
 * comment's `source`, so every rejection path must go through {@link rejectTask}.
 *
 * @module server/tasks/rejection
 */
import type { Db } from '@/server/db/client';

/** `task_comments.source` of a rejection comment. */
export const REJECTION_SOURCE = 'rejection';

/** Longest accepted rejection reason. */
export const MAX_REJECTION_REASON = 2000;

/** Input of {@link rejectTask}. */
export interface RejectTaskInput {
     taskId: string;
     /** User who rejects. */
     userId: string;
     /** Column the task goes back to; omitted keeps the current column. */
     columnId?: string | null;
     /** Why the task was rejected (optional, shown to the agent). */
     reason?: string | null;
}

/** Result of {@link rejectTask}. */
export interface RejectTaskResult {
     commentId: string;
     /** Result link that was withdrawn, if there was one. */
     withdrawnResult: string | null;
}

/**
 * Builds the rejection comment text.
 *
 * @param reason - Reason given by the reviewer (may be empty)
 * @param withdrawnResult - Withdrawn result link, if any
 * @returns Comment content in markdown
 */
export function rejectionComment(reason: string | null | undefined, withdrawnResult: string | null): string {
     const trimmed = reason?.trim();
     const head = trimmed ? `Odrzucono: ${trimmed}` : 'Odrzucono bez podania powodu.';
     return withdrawnResult ? `${head}\n\nWycofany wynik: ${withdrawnResult}` : head;
}

/**
 * Rejects a task in one transaction: reopens it, moves it back (when a column is given),
 * withdraws `agent_output_url` and writes a rejection comment.
 *
 * @param db - Prisma client
 * @param input - {@link RejectTaskInput}; access must be checked by the caller
 * @returns The comment id and the withdrawn result link
 * @throws Error when the reason is too long or the column is on another board
 */
export async function rejectTask(db: Db, input: RejectTaskInput): Promise<RejectTaskResult> {
     if ((input.reason?.trim().length ?? 0) > MAX_REJECTION_REASON) throw new RangeError(`Reason longer than ${MAX_REJECTION_REASON} characters`);
     const task = await db.tasks.findUniqueOrThrow({ where: { id: input.taskId }, select: { board_id: true, agent_output_url: true } });
     if (input.columnId) {
          const column = await db.columns.findUnique({ where: { id: input.columnId }, select: { board_id: true } });
          if (column?.board_id !== task.board_id) throw new RangeError('Column is not on the task board');
     }
     const withdrawnResult = task.agent_output_url ?? null;
     const [, comment] = await db.$transaction([
          db.tasks.update({
               where: { id: input.taskId },
               data: { completed: false, agent_output_url: null, ...(input.columnId && { column_id: input.columnId }) },
          }),
          db.task_comments.create({
               data: { task_id: input.taskId, user_id: input.userId, content: rejectionComment(input.reason, withdrawnResult), source: REJECTION_SOURCE },
               select: { id: true },
          }),
     ]);
     return { commentId: comment.id, withdrawnResult };
}
