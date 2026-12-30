/**
 * Autosave of the campaign mails (NG-110): one save after a 3 s pause, nothing
 * sent while a field is empty, a refused save shown and not repeated, a lost
 * connection retried, and everything saved at once when the editor is left.
 * Run: npm run test:ui
 *
 * @module tests/ui/mails-autosave
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AutosaveTimers } from '../../src/lib/autosave';
import { MAIL_AUTOSAVE_TIMINGS, MailSaveRejected, MailsAutosave, saveStateLabel, type MailsSaveState } from '../../src/app/components/Outreach/mailsAutosave';
import type { OutreachStep } from '../../src/app/types/outreachTypes';

/** Manual clock: timers fire only when the test advances time. */
class FakeClock implements AutosaveTimers {
     private time = 0;
     private seq = 0;
     private jobs = new Map<number, { at: number; fn: () => void }>();

     setTimeout = (fn: () => void, ms: number): unknown => {
          const id = ++this.seq;
          this.jobs.set(id, { at: this.time + ms, fn });
          return id;
     };

     clearTimeout = (handle: unknown): void => {
          this.jobs.delete(handle as number);
     };

     now = (): number => this.time;

     /**
      * Moves time forward, running due timers and the promises they start.
      *
      * @param ms - Milliseconds to advance.
      */
     async advance(ms: number): Promise<void> {
          const end = this.time + ms;
          for (;;) {
               const due = [...this.jobs.entries()].filter(([, j]) => j.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
               if (!due) break;
               this.jobs.delete(due[0]);
               this.time = due[1].at;
               due[1].fn();
               await settle();
          }
          this.time = end;
          await settle();
     }
}

/** Lets pending promise callbacks run. */
async function settle(): Promise<void> {
     for (let i = 0; i < 10; i++) await Promise.resolve();
}

/**
 * @param body - Body of the only mail.
 * @returns Steps as the editor sends them.
 */
function steps(body: string): OutreachStep[] {
     return [{ position: 0, delay_days: 0, subject: 'Wycena multisplita', body, mode: 'new_thread' }];
}

/**
 * @param save - Save implementation.
 * @returns Autosave, its clock and the states it reported.
 */
function setup(save: (steps: OutreachStep[]) => Promise<void>) {
     const clock = new FakeClock();
     const states: MailsSaveState[] = [];
     const autosave = new MailsAutosave({ save, timers: clock, onChange: () => states.push(autosave.getState()) });
     return { clock, states, autosave };
}

test('the pause before a save is 3 seconds', () => {
     assert.equal(MAIL_AUTOSAVE_TIMINGS.debounceMs, 3000);
});

test('typing with short breaks gives one save, 3 s after the last key', async () => {
     const saves: OutreachStep[][] = [];
     const { clock, states, autosave } = setup(async (s) => void saves.push(s));
     autosave.change(steps('D'));
     await clock.advance(2000);
     autosave.change(steps('Dz'));
     await clock.advance(2999);
     assert.equal(saves.length, 0);
     await clock.advance(1);
     assert.deepEqual(saves, [steps('Dz')]);
     await clock.advance(60_000);
     assert.equal(saves.length, 1, 'nothing is sent again without a change');
     assert.deepEqual(states, ['dirty', 'saving', 'saved']);
     assert.equal(autosave.hasUnsaved(), false);
});

test('an empty field holds the save until it is filled in', async () => {
     const saves: OutreachStep[][] = [];
     const { clock, autosave } = setup(async (s) => void saves.push(s));
     autosave.change(steps('Treść'));
     await clock.advance(1000);
     autosave.change(null);
     await clock.advance(10_000);
     assert.equal(saves.length, 0);
     assert.equal(autosave.getState(), 'invalid');
     assert.equal(autosave.hasUnsaved(), true);
     assert.equal(await autosave.flush(), false);
     autosave.change(steps('Treść poprawiona'));
     await clock.advance(3000);
     assert.deepEqual(saves, [steps('Treść poprawiona')]);
     assert.equal(autosave.getState(), 'saved');
});

test('a save the server refuses is tried once and its reason is kept for the field', async () => {
     let calls = 0;
     const { clock, autosave } = setup(async () => {
          calls += 1;
          throw new MailSaveRejected('Kampania jest zarchiwizowana');
     });
     autosave.change(steps('Treść'));
     await clock.advance(3000);
     assert.equal(calls, 1);
     assert.equal(autosave.getState(), 'error');
     assert.equal(autosave.getError(), 'Kampania jest zarchiwizowana');
     await clock.advance(120_000);
     assert.equal(calls, 1, 'no retry until the text changes');
     assert.equal(autosave.hasUnsaved(), true);
     autosave.change(steps('Treść 2'));
     await clock.advance(3000);
     assert.equal(calls, 2);
});

test('a lost connection keeps the text and tries again by itself', async () => {
     const saves: OutreachStep[][] = [];
     let online = false;
     const { clock, autosave } = setup(async (s) => {
          if (!online) throw new Error('Failed to fetch');
          saves.push(s);
     });
     autosave.change(steps('Treść'));
     await clock.advance(3000);
     assert.equal(autosave.getState(), 'error');
     assert.ok(autosave.getError());
     online = true;
     await clock.advance(MAIL_AUTOSAVE_TIMINGS.retryMs[0]);
     assert.deepEqual(saves, [steps('Treść')]);
     assert.equal(autosave.getState(), 'saved');
     assert.equal(autosave.getError(), null);
});

test('leaving the editor saves at once, without waiting for the pause', async () => {
     const saves: OutreachStep[][] = [];
     const { clock, autosave } = setup(async (s) => void saves.push(s));
     autosave.change(steps('Treść przed zmianą zakładki'));
     await clock.advance(500);
     assert.equal(await autosave.flush(), true);
     assert.deepEqual(saves, [steps('Treść przed zmianą zakładki')]);
     await clock.advance(10_000);
     assert.equal(saves.length, 1);
});

test('closing after a flush still lets the running save finish', async () => {
     const saves: OutreachStep[][] = [];
     const { autosave } = setup(async (s) => void saves.push(s));
     autosave.change(steps('Ostatnie zdanie'));
     await autosave.close();
     assert.deepEqual(saves, [steps('Ostatnie zdanie')]);
     autosave.change(steps('po zamknięciu'));
     assert.equal(saves.length, 1);
});

test('the top bar says what happened to the text', () => {
     assert.equal(saveStateLabel('idle'), '');
     assert.equal(saveStateLabel('dirty'), 'Niezapisane zmiany');
     assert.equal(saveStateLabel('saving'), 'Zapisuję');
     assert.equal(saveStateLabel('saved'), 'Zapisano przed chwilą');
     assert.equal(saveStateLabel('invalid'), 'Nie zapisano: uzupełnij pola');
     assert.equal(saveStateLabel('error'), 'Nie udało się zapisać');
});
