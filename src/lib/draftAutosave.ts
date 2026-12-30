/**
 * Autosave of a draft that is saved whole, on top of {@link AutosaveQueue}: one
 * save after a 3 s pause in typing. On top of the queue it knows two things: a
 * draft that cannot be saved yet (an empty or half-typed field) is not sent at
 * all, and a save the server refuses (a rule, not the network) is not repeated
 * until the draft changes. Used by the mails of a campaign and by a newsletter
 * issue. Independent of React, so it is unit tested with a fake clock.
 *
 * @module lib/draftAutosave
 */

import { AutosaveQueue, type AutosaveTimers } from './autosave';

/** A save waits for a 3 s pause, at the latest 30 s of typing without one. */
export const DRAFT_AUTOSAVE_TIMINGS = { debounceMs: 3000, maxWaitMs: 30_000, retryMs: [5000, 15_000, 30_000] } as const;

/** What happened to the text, shown in the top bar. */
export type DraftSaveState = 'idle' | 'dirty' | 'invalid' | 'saving' | 'saved' | 'error';

const STATE_LABELS: Record<DraftSaveState, string> = {
     idle: '',
     dirty: 'Niezapisane zmiany',
     invalid: 'Nie zapisano: uzupełnij pola',
     saving: 'Zapisuję',
     saved: 'Zapisano przed chwilą',
     error: 'Nie udało się zapisać',
};

const CONNECTION_ERROR = 'Nie udało się zapisać. Ponowię próbę za chwilę.';

/**
 * @param state - Save state.
 * @returns Short text for the top bar; empty before the first change.
 */
export function saveStateLabel(state: DraftSaveState): string {
     return STATE_LABELS[state];
}

/** The server understood the save and refused it; trying again would not help. */
export class SaveRejected extends Error {
     /** @param message - The server's reason, shown at the field. */
     constructor(message: string) {
          super(message);
          this.name = 'SaveRejected';
     }
}

/** Options of {@link DraftAutosave}. */
export interface DraftAutosaveOptions<T> {
     /** Saves the whole draft; throws {@link SaveRejected} for a refusal, anything else for a failure worth retrying. */
     save: (draft: T) => Promise<void>;
     /** Called when the state or the error text changes. */
     onChange?: () => void;
     timers?: AutosaveTimers;
}

/**
 * Debounced save of one draft that is always saved whole.
 *
 * @typeParam T - The draft as it is sent to the server.
 *
 * @example
 * const autosave = new DraftAutosave<Step[]>({ save: (steps) => api.save(steps) });
 * autosave.change(toSteps(drafts, known)); // null while a field is empty
 * await autosave.close(); // when the campaign view goes away
 */
export class DraftAutosave<T> {
     private readonly queue: AutosaveQueue<{ draft: T }>;
     /** The newest draft cannot be saved (an empty field). */
     private invalid = false;
     private rejection: string | null = null;
     private reported: string | null = null;
     private closed = false;

     /** @param options - Save function, change callback and timers. */
     constructor(private readonly options: DraftAutosaveOptions<T>) {
          this.queue = new AutosaveQueue<{ draft: T }>({
               ...DRAFT_AUTOSAVE_TIMINGS,
               retryMs: [...DRAFT_AUTOSAVE_TIMINGS.retryMs],
               timers: options.timers,
               save: (patch) => this.save(patch.draft),
               onStatus: () => this.report(),
          });
     }

     /**
      * Records the newest draft and (re)starts the pause before saving.
      *
      * @param draft - The draft ready to save, or null when it cannot be saved yet.
      */
     change(draft: T | null): void {
          if (this.closed) return;
          this.invalid = draft === null;
          this.rejection = null;
          if (draft !== null) this.queue.update({ draft });
          this.report();
     }

     /**
      * Saves now, without waiting for the pause.
      *
      * @returns Whether everything typed is saved.
      */
     async flush(): Promise<boolean> {
          if (this.invalid) return false;
          try {
               await this.queue.flush();
          } catch {
               return false;
          }
          return this.rejection === null;
     }

     /**
      * Saves what is pending and stops; later changes are ignored.
      *
      * @returns Resolves when the last save has finished.
      */
     async close(): Promise<void> {
          this.closed = true;
          await this.flush();
          this.queue.dispose();
     }

     /** @returns Whether the editor holds text the server does not have. */
     hasUnsaved(): boolean {
          return this.invalid || this.rejection !== null || this.queue.hasUnsaved();
     }

     /** @returns Current state. */
     getState(): DraftSaveState {
          if (this.invalid) return 'invalid';
          if (this.rejection !== null) return 'error';
          return this.queue.getStatus();
     }

     /** @returns Why the last save failed, or null. */
     getError(): string | null {
          if (this.invalid) return null;
          return this.rejection ?? (this.queue.getStatus() === 'error' ? CONNECTION_ERROR : null);
     }

     /**
      * Runs one save of the queue.
      *
      * @param draft - Draft of the patch.
      */
     private async save(draft: T | undefined): Promise<void> {
          // An empty field appeared while the pause ran: keep the text here, send nothing
          if (draft === undefined || this.invalid) return;
          try {
               await this.options.save(draft);
               this.rejection = null;
          } catch (err) {
               // A refusal is final for this text: resolving stops the queue's retries
               if (!(err instanceof SaveRejected)) throw err;
               this.rejection = err.message;
          }
     }

     /** Tells the owner when the state or the error changed. */
     private report(): void {
          const key = `${this.getState()}|${this.getError() ?? ''}`;
          if (key === this.reported) return;
          this.reported = key;
          this.options.onChange?.();
     }
}
