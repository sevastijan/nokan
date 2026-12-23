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

/** Typed text fields: their autosaves during one edit share a history entry. */
export const TEXT_FIELDS: readonly string[] = ['title', 'description', 'bug_url', 'bug_scenario'];

/** Longest pause between two saves that still counts as the same edit. */
export const EDIT_SESSION_MS = 5 * 60 * 1000;

/** Longest time one history entry keeps collecting saves, counted from its creation. */
export const MAX_EDIT_SESSION_MS = 30 * 60 * 1000;

/** What {@link continuesEditSession} needs to know about a save. */
export interface EditSessionInput {
     /** Newest history entry of the task, if any. */
     last: { changed_by: string | null; changed_fields: string[]; created_at: Date } | null;
     /** When the task was last written before this save. */
     lastActivityAt: Date | null;
     /** Time of this save. */
     now: Date;
     /** Author of this save. */
     userId: string;
     /** Snapshot fields this save changes. */
     changedFields: string[];
}

/**
 * Tells whether a save continues the edit recorded by the newest history entry:
 * same author, only typed text on both sides, no pause longer than
 * {@link EDIT_SESSION_MS} and an entry younger than {@link MAX_EDIT_SESSION_MS}.
 * The age limit anchors the session on the entry itself: the task row is also written
 * by changes that leave no history (reordering, completion), so its time alone could
 * revive an old entry. Such a save needs no entry (and no notification) of its own,
 * the entry already holds the state from before the edit.
 *
 * @param input - The save and the newest entry.
 * @returns True when the save belongs to that entry.
 * @example continuesEditSession({ last: newestSnapshot, lastActivityAt: task.updated_at, now: new Date(), userId, changedFields: ['description'] })
 */
export function continuesEditSession({ last, lastActivityAt, now, userId, changedFields }: EditSessionInput): boolean {
     if (!last || !lastActivityAt || changedFields.length === 0) return false;
     if (last.changed_by !== userId) return false;
     const textOnly = (fields: string[]) => fields.length > 0 && fields.every((f) => TEXT_FIELDS.includes(f));
     if (!textOnly(changedFields) || !textOnly(last.changed_fields)) return false;
     if (now.getTime() - last.created_at.getTime() > MAX_EDIT_SESSION_MS) return false;
     return now.getTime() - lastActivityAt.getTime() <= EDIT_SESSION_MS;
}
