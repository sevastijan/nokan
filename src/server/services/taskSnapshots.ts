import type { Db } from '@/server/db/client';

/**
 * Appends a version to a task's history.
 *
 * @param db - Prisma client.
 * @param entry - Task, author, the state before the change and the changed fields.
 * @returns Nothing; failures are logged, never thrown (history is best-effort, as before).
 */
export async function recordTaskSnapshot(
     db: Db,
     entry: { taskId: string; changedBy: string | null; snapshot: Record<string, unknown>; changedFields: string[] },
): Promise<void> {
     try {
          const last = await db.task_snapshots.findFirst({ where: { task_id: entry.taskId }, orderBy: { version: 'desc' }, select: { version: true } });
          await db.task_snapshots.create({
               data: {
                    task_id: entry.taskId,
                    version: (last?.version ?? 0) + 1,
                    changed_by: entry.changedBy,
                    snapshot: entry.snapshot as object,
                    changed_fields: entry.changedFields,
               },
          });
     } catch (err) {
          console.error('[taskSnapshots] could not record snapshot:', err);
     }
}
