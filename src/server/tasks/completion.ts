/**
 * Keeps a task's `completed` flag in step with its column, for every write path
 * (board drag and drop, task view saves, MCP `move_task`, public API).
 *
 * @module server/tasks/completion
 */
import type { Db } from '@/server/db/client';
import { getColumnRole } from '@/lib/dashboard';

/** Task fields needed to decide its completion after a move. */
export interface CompletionSubject {
     id: string;
     type: string | null;
     completed: boolean;
}

/**
 * Decides the `completed` value a column move implies: entering a done column completes
 * the task, leaving one reopens it. A story with open subtasks is not completed by a move.
 *
 * @param db - Prisma client
 * @param task - Task being moved
 * @param fromColumnId - Column the task leaves
 * @param toColumnId - Column the task enters
 * @returns The value `completed` should take, or undefined when the move does not change it
 */
export async function completionForMove(db: Db, task: CompletionSubject, fromColumnId: string, toColumnId: string): Promise<boolean | undefined> {
     if (fromColumnId === toColumnId) return undefined;
     const columns = await db.columns.findMany({ where: { id: { in: [fromColumnId, toColumnId] } }, select: { id: true, title: true } });
     const isDone = (columnId: string) => getColumnRole(columns.find((c) => c.id === columnId)?.title ?? '') === 'done';
     const entersDone = isDone(toColumnId);
     const leavesDone = isDone(fromColumnId);
     if (entersDone === leavesDone) return undefined;
     if (!entersDone) return task.completed ? false : undefined;
     if (task.completed) return undefined;
     if (task.type === 'story') {
          const openSubtasks = await db.tasks.count({ where: { parent_id: task.id, completed: false } });
          if (openSubtasks > 0) return undefined;
     }
     return true;
}
