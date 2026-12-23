import type { Db } from '@/server/db/client';
import { continuesEditSession } from '@/app/lib/taskSnapshots';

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

/**
 * Records a task edit in the history. Autosaves of one typing session (see
 * {@link continuesEditSession}) join the entry that opened the session instead of
 * adding a version each, so a description written over a minute is one entry.
 *
 * @param db - Prisma client.
 * @param entry - Task, author, the state before the change, the changed fields and when the task was last written.
 * @returns The changed fields that are new to the history entry: the ones worth announcing.
 *          Empty when the save only continued an edit that is already recorded.
 */
export async function recordTaskEdit(
     db: Db,
     entry: { taskId: string; changedBy: string; snapshot: Record<string, unknown>; changedFields: string[]; lastActivityAt: Date | null },
): Promise<string[]> {
     try {
          const last = await db.task_snapshots.findFirst({
               where: { task_id: entry.taskId },
               orderBy: { version: 'desc' },
               select: { id: true, changed_by: true, changed_fields: true, created_at: true },
          });
          if (last && continuesEditSession({ last, lastActivityAt: entry.lastActivityAt, now: new Date(), userId: entry.changedBy, changedFields: entry.changedFields })) {
               const added = entry.changedFields.filter((f) => !last.changed_fields.includes(f));
               if (added.length > 0) await db.task_snapshots.update({ where: { id: last.id }, data: { changed_fields: [...last.changed_fields, ...added] } });
               return added;
          }
     } catch (err) {
          console.error('[taskSnapshots] could not read the last snapshot:', err);
     }
     await recordTaskSnapshot(db, entry);
     return entry.changedFields;
}
