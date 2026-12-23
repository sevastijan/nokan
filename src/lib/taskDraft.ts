/**
 * Bookkeeping of a task card being edited, independent of React: which fields the
 * user changed and the server does not have yet. Lets the card keep what is being
 * typed when a save finishes or fresh data arrives in the middle of an edit.
 *
 * @module lib/taskDraft
 */

/**
 * Autosave timings of the task card: a save waits for a 3 s pause in typing and,
 * as a safety net for long uninterrupted typing, happens at the latest every 30 s.
 */
export const TASK_AUTOSAVE_TIMINGS = { debounceMs: 3000, maxWaitMs: 30_000 } as const;

/**
 * Tracks the fields of a record that are edited locally and not saved yet.
 *
 * @example
 * const dirty = new DirtyFields<TaskDetail>();
 * dirty.mark({ description: 'new text' });
 * dirty.beginSave();
 * try { await save(task); dirty.endSave(true); } catch { dirty.endSave(false); }
 * setTask((local) => dirty.overlay(fetched, local)); // edits made meanwhile survive
 */
export class DirtyFields<T extends object> {
     private pending = new Set<keyof T>();
     private inFlight = new Set<keyof T>();

     /**
      * Marks fields as edited.
      *
      * @param changes - The changed fields (only the keys matter)
      */
     mark(changes: Partial<T>): void {
          for (const key of Object.keys(changes) as Array<keyof T>) this.pending.add(key);
     }

     /** Call right before sending a save: the edits so far are now on their way. */
     beginSave(): void {
          for (const key of this.pending) this.inFlight.add(key);
          this.pending.clear();
     }

     /**
      * Call when the save started with {@link beginSave} ends.
      *
      * @param ok - Whether the server accepted it; a failed save makes its fields pending again
      */
     endSave(ok: boolean): void {
          if (!ok) for (const key of this.inFlight) this.pending.add(key);
          this.inFlight.clear();
     }

     /**
      * @returns Whether some edit is still waiting for a save (edits being saved do not count)
      */
     hasPending(): boolean {
          return this.pending.size > 0;
     }

     /** Forgets all edits, e.g. after loading another record. */
     reset(): void {
          this.pending.clear();
          this.inFlight.clear();
     }

     /**
      * Merges a record from the server with the local one: server values everywhere
      * except the fields edited locally (waiting or being saved), which keep the local value.
      *
      * @param fetched - Record as the server returned it
      * @param local - Record as the editor holds it, if any
      * @returns Record to show
      */
     overlay(fetched: T, local: T | null | undefined): T {
          if (!local) return fetched;
          const merged = { ...fetched };
          for (const key of [...this.pending, ...this.inFlight]) {
               if (key in local) merged[key] = local[key];
          }
          return merged;
     }
}
