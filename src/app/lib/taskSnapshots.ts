/**
 * Which task fields a history snapshot keeps, and how to compare two states.
 * Shared by the server (writing snapshots) and the UI (showing them).
 *
 * @module lib/taskSnapshots
 */

/** Task fields recorded in task_snapshots. */
export const SNAPSHOTABLE_FIELDS = [
     'title',
     'description',
     'column_id',
     'priority',
     'user_id',
     'status_id',
     'start_date',
     'end_date',
     'due_date',
     'completed',
     'type',
     'parent_id',
     'bug_url',
     'bug_scenario',
     'is_recurring',
     'recurrence_type',
     'recurrence_interval',
] as const;

/**
 * Picks the snapshot fields present on a task.
 *
 * @param task - Task as the API sends it (dates as "YYYY-MM-DD").
 * @returns Snapshot object.
 */
export function pickSnapshotFields(task: Record<string, unknown>): Record<string, unknown> {
     const snapshot: Record<string, unknown> = {};
     for (const field of SNAPSHOTABLE_FIELDS) {
          if (field in task) snapshot[field] = task[field];
     }
     return snapshot;
}

/**
 * Lists the snapshot fields whose values differ.
 *
 * @param before - Earlier snapshot.
 * @param after - Later snapshot.
 * @returns Names of changed fields, in SNAPSHOTABLE_FIELDS order.
 */
export function diffFields(before: Record<string, unknown>, after: Record<string, unknown>): string[] {
     const changed: string[] = [];
     for (const field of SNAPSHOTABLE_FIELDS) {
          const a = before[field] ?? null;
          const b = after[field] ?? null;
          if (JSON.stringify(a) !== JSON.stringify(b)) changed.push(field);
     }
     return changed;
}
