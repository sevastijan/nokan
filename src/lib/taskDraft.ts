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
 * const keys = dirty.beginSave();
 * try { await save(pickFields(task, keys)); dirty.endSave(keys, true); } catch { dirty.endSave(keys, false); }
 * setTask((local) => dirty.overlay(fetched, local)); // edits made meanwhile survive
 */
export class DirtyFields<T extends object> {
     private pending = new Set<keyof T>();
     private inFlight = new Map<keyof T, number>();

     /**
      * Marks fields as edited.
      *
      * @param changes - The changed fields (only the keys matter)
      */
     mark(changes: Partial<T>): void {
          for (const key of Object.keys(changes) as Array<keyof T>) this.pending.add(key);
     }

     /**
      * Call right before sending a save: the edits so far are now on their way.
      *
      * @returns The fields this save carries; send only these and pass them to {@link endSave}
      */
     beginSave(): Array<keyof T> {
          const keys = [...this.pending];
          for (const key of keys) this.inFlight.set(key, (this.inFlight.get(key) ?? 0) + 1);
          this.pending.clear();
          return keys;
     }

     /**
      * Call when a save started with {@link beginSave} ends. Saves may overlap:
      * each one settles only its own fields.
      *
      * @param keys - What that {@link beginSave} returned
      * @param ok - Whether the server accepted it; a failed save makes its fields pending again
      */
     endSave(keys: Array<keyof T>, ok: boolean): void {
          for (const key of keys) {
               const left = (this.inFlight.get(key) ?? 1) - 1;
               if (left > 0) this.inFlight.set(key, left);
               else this.inFlight.delete(key);
               if (!ok) this.pending.add(key);
          }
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
          for (const key of [...this.pending, ...this.inFlight.keys()]) {
               if (key in local) merged[key] = local[key];
          }
          return merged;
     }
}

/**
 * Picks the given fields of a record, skipping the ones it does not have.
 *
 * @param record - Source record
 * @param keys - Fields to keep
 * @returns Record with those fields only
 * @example pickFields({ title: 'A', description: 'B' }, ['description']) // { description: 'B' }
 */
export function pickFields<T extends object>(record: T, keys: ReadonlyArray<PropertyKey>): Partial<T> {
     const picked: Partial<T> = {};
     for (const key of keys) {
          if (key in record) picked[key as keyof T] = record[key as keyof T];
     }
     return picked;
}
