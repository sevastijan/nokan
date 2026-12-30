/**
 * Autosave of the campaign mails on top of {@link AutosaveQueue}: one save
 * after a 3 s pause in typing. On top of the queue it knows two things about
 * mails: a draft with an empty field is not sent at all, and a save the server
 * refuses (a rule, not the network) is not repeated until the text changes.
 * Independent of React, so it is unit tested with a fake clock.
 *
 * @module app/components/Outreach/mailsAutosave
 */

import { AutosaveQueue, type AutosaveTimers } from '@/lib/autosave';
import type { OutreachStep } from '@/app/types/outreachTypes';

/** A save waits for a 3 s pause, at the latest 30 s of typing without one. */
export const MAIL_AUTOSAVE_TIMINGS = { debounceMs: 3000, maxWaitMs: 30_000, retryMs: [5000, 15_000, 30_000] } as const;

/** What happened to the text, shown in the top bar. */
export type MailsSaveState = 'idle' | 'dirty' | 'invalid' | 'saving' | 'saved' | 'error';

const STATE_LABELS: Record<MailsSaveState, string> = {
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
export function saveStateLabel(state: MailsSaveState): string {
     return STATE_LABELS[state];
}

/** The server understood the save and refused it; trying again would not help. */
export class MailSaveRejected extends Error {
     /** @param message - The server's reason, shown at the field. */
     constructor(message: string) {
          super(message);
          this.name = 'MailSaveRejected';
     }
}

/** Options of {@link MailsAutosave}. */
export interface MailsAutosaveOptions {
     /** Saves all mails; throws {@link MailSaveRejected} for a refusal, anything else for a failure worth retrying. */
     save: (steps: OutreachStep[]) => Promise<void>;
     /** Called when the state or the error text changes. */
     onChange?: () => void;
     timers?: AutosaveTimers;
}

/**
 * Debounced save of all mails of one campaign.
 *
 * @example
 * const autosave = new MailsAutosave({ save: (steps) => api.save(steps) });
 * autosave.change(toSteps(drafts, known)); // null while a field is empty
 * await autosave.close(); // when the campaign view goes away
 */
export class MailsAutosave {
     private readonly queue: AutosaveQueue<{ steps: OutreachStep[] }>;
     /** The newest draft cannot be saved (an empty field). */
     private invalid = false;
     private rejection: string | null = null;
     private reported: string | null = null;
     private closed = false;

     /** @param options - Save function, change callback and timers. */
     constructor(private readonly options: MailsAutosaveOptions) {
          this.queue = new AutosaveQueue<{ steps: OutreachStep[] }>({
               ...MAIL_AUTOSAVE_TIMINGS,
               retryMs: [...MAIL_AUTOSAVE_TIMINGS.retryMs],
               timers: options.timers,
               save: (patch) => this.save(patch.steps),
               onStatus: () => this.report(),
          });
     }

     /**
      * Records the newest draft and (re)starts the pause before saving.
      *
      * @param steps - All mails ready to save, or null when a field is still empty.
      */
     change(steps: OutreachStep[] | null): void {
          if (this.closed) return;
          this.invalid = steps === null;
          this.rejection = null;
          if (steps) this.queue.update({ steps });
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
     getState(): MailsSaveState {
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
      * @param steps - Mails of the patch.
      */
     private async save(steps: OutreachStep[] | undefined): Promise<void> {
          // An empty field appeared while the pause ran: keep the text here, send nothing
          if (!steps || this.invalid) return;
          try {
               await this.options.save(steps);
               this.rejection = null;
          } catch (err) {
               // A refusal is final for this text: resolving stops the queue's retries
               if (!(err instanceof MailSaveRejected)) throw err;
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
