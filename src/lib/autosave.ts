/**
 * Autosave scheduler, independent of React: collects field changes into one
 * patch and saves it after a short pause in typing, at the latest after
 * `maxWaitMs` of continuous typing. One save runs at a time; changes made
 * meanwhile go into the next one. A failed save keeps its fields and is retried
 * with backoff, so nothing typed is dropped.
 *
 * @module lib/autosave
 */

/** What the editor shows next to the page. */
export type AutosaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

/** Timer functions, injectable for tests. */
export interface AutosaveTimers {
     setTimeout: (fn: () => void, ms: number) => unknown;
     clearTimeout: (handle: unknown) => void;
     now: () => number;
}

/** Options of {@link AutosaveQueue}. */
export interface AutosaveOptions<P extends object> {
     /** Persists a patch; rejects when the save failed. */
     save: (patch: Partial<P>) => Promise<void>;
     /** Called on every status change. */
     onStatus?: (status: AutosaveStatus) => void;
     /** Pause in typing after which the patch is saved. */
     debounceMs?: number;
     /** Longest time a change may wait while the user keeps typing. */
     maxWaitMs?: number;
     /** Delays between retries of a failed save; the last one repeats. */
     retryMs?: number[];
     timers?: AutosaveTimers;
}

const DEFAULT_TIMERS: AutosaveTimers = {
     setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
     clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
     now: () => Date.now(),
};

/**
 * Debounced, retrying save queue for one document.
 *
 * @example
 * const queue = new AutosaveQueue<{ title: string; content: unknown }>({ save: (patch) => api.update(id, patch) });
 * queue.update({ title: 'Plan' });
 * await queue.flush(); // before leaving the page
 */
export class AutosaveQueue<P extends object> {
     private pending: Partial<P> = {};
     private hasPendingFields = false;
     private inFlight: Promise<void> | null = null;
     private timer: unknown = null;
     private firstChangeAt: number | null = null;
     private failures = 0;
     private status: AutosaveStatus = 'idle';
     private disposed = false;
     private readonly debounceMs: number;
     private readonly maxWaitMs: number;
     private readonly retryMs: number[];
     private readonly timers: AutosaveTimers;

     /**
      * @param options - Save function, callbacks and timings
      */
     constructor(private readonly options: AutosaveOptions<P>) {
          this.debounceMs = options.debounceMs ?? 800;
          this.maxWaitMs = options.maxWaitMs ?? 4000;
          this.retryMs = options.retryMs?.length ? options.retryMs : [2000, 5000, 10000];
          this.timers = options.timers ?? DEFAULT_TIMERS;
     }

     /**
      * Records changed fields and schedules a save.
      *
      * @param patch - Fields with their newest values
      */
     update(patch: Partial<P>): void {
          if (this.disposed) return;
          this.pending = { ...this.pending, ...patch };
          this.hasPendingFields = true;
          if (this.firstChangeAt === null) this.firstChangeAt = this.timers.now();
          this.setStatus(this.status === 'error' ? 'error' : 'dirty');
          this.schedule(this.failures ? this.retryDelay() : this.debounceMs);
     }

     /**
      * Saves everything pending now and waits for it.
      *
      * @returns Resolves when nothing is left to save; rejects when the last save failed
      */
     async flush(): Promise<void> {
          this.clearTimer();
          if (this.inFlight) await this.inFlight.catch(() => undefined);
          if (!this.hasPendingFields) {
               if (this.status === 'error') throw new Error('Autosave failed');
               return;
          }
          await this.run();
          if (this.status === 'error') throw new Error('Autosave failed');
     }

     /**
      * @returns Whether some change is not saved yet (waiting or being saved)
      */
     hasUnsaved(): boolean {
          return this.hasPendingFields || this.inFlight !== null;
     }

     /**
      * @returns Copy of the fields waiting to be saved
      */
     peek(): Partial<P> {
          return { ...this.pending };
     }

     /**
      * @returns Current status
      */
     getStatus(): AutosaveStatus {
          return this.status;
     }

     /** Stops timers; later updates are ignored. Call {@link flush} first to keep changes. */
     dispose(): void {
          this.disposed = true;
          this.clearTimer();
     }

     /**
      * Arms the save timer, never later than `maxWaitMs` after the first unsaved change.
      *
      * @param delay - Wanted delay
      */
     private schedule(delay: number): void {
          this.clearTimer();
          const waited = this.firstChangeAt === null ? 0 : this.timers.now() - this.firstChangeAt;
          const ms = this.failures ? delay : Math.max(0, Math.min(delay, this.maxWaitMs - waited));
          this.timer = this.timers.setTimeout(() => {
               this.timer = null;
               void this.run();
          }, ms);
     }

     /** Sends the pending patch (after any save in flight). */
     private async run(): Promise<void> {
          // Another caller may start a save while this one waits: wait for that too.
          while (this.inFlight) await this.inFlight.catch(() => undefined);
          if (!this.hasPendingFields || this.disposed) return;
          const patch = this.pending;
          this.pending = {};
          this.hasPendingFields = false;
          this.firstChangeAt = null;
          this.setStatus('saving');
          const attempt = this.options.save(patch);
          this.inFlight = attempt;
          try {
               await attempt;
               this.inFlight = null;
               this.failures = 0;
               if (this.hasPendingFields) {
                    this.setStatus('dirty');
                    this.schedule(this.debounceMs);
               } else this.setStatus('saved');
          } catch {
               this.inFlight = null;
               // Keep the failed fields unless a newer value arrived meanwhile.
               this.pending = { ...patch, ...this.pending };
               this.hasPendingFields = true;
               this.failures += 1;
               this.setStatus('error');
               if (!this.disposed) this.schedule(this.retryDelay());
          }
     }

     /** @returns Delay before the next retry */
     private retryDelay(): number {
          return this.retryMs[Math.min(this.failures - 1, this.retryMs.length - 1)] ?? this.retryMs[0];
     }

     private clearTimer(): void {
          if (this.timer !== null) this.timers.clearTimeout(this.timer);
          this.timer = null;
     }

     /** @param status - New status, reported only when it changes */
     private setStatus(status: AutosaveStatus): void {
          if (status === this.status) return;
          this.status = status;
          this.options.onStatus?.(status);
     }
}
