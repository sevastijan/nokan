/**
 * Tests of the task card autosave: timings (3 s pause, save on close), edits kept
 * while a save or a refetch is running, and which saves share one history entry.
 * Run: npm run test:ui
 *
 * @module tests/ui/task-draft
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AutosaveQueue, type AutosaveTimers } from '../../src/lib/autosave';
import { DirtyFields, TASK_AUTOSAVE_TIMINGS } from '../../src/lib/taskDraft';
import { continuesEditSession, EDIT_SESSION_MS } from '../../src/app/lib/taskSnapshots';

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
      * @param ms - Milliseconds to advance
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

type Card = { title: string; description: string; priority: string | null; comments: string[] };

/**
 * Wires a card draft the way the task view does: every edit marks its fields and
 * pokes the queue, a save sends the whole card.
 *
 * @param send - Fake server call, receives the card as sent
 * @returns Clock, queue, tracker and an `edit` helper
 */
function setupCard(send: (card: Card) => Promise<void>) {
     const clock = new FakeClock();
     const dirty = new DirtyFields<Card>();
     let card: Card = { title: 'T', description: '', priority: null, comments: [] };
     const queue = new AutosaveQueue<object>({
          timers: clock,
          ...TASK_AUTOSAVE_TIMINGS,
          save: async () => {
               if (!dirty.hasPending()) return;
               dirty.beginSave();
               try {
                    await send({ ...card });
                    dirty.endSave(true);
               } catch (err) {
                    dirty.endSave(false);
                    throw err;
               }
          },
     });
     const edit = (changes: Partial<Card>) => {
          card = { ...card, ...changes };
          dirty.mark(changes);
          queue.update({});
     };
     return { clock, queue, dirty, edit, getCard: () => card, setCard: (next: Card) => (card = next) };
}

test('typing for 30 s with short gaps saves once, 3 s after the last key', async () => {
     const sent: Card[] = [];
     const { clock, edit } = setupCard(async (c) => void sent.push(c));
     for (let i = 0; i < 20; i++) {
          edit({ description: `text ${i}` });
          await clock.advance(1400);
     }
     // 28 s of typing so far, the longest gap was 1.4 s: nothing saved yet
     assert.equal(sent.length, 0);
     await clock.advance(1599);
     assert.equal(sent.length, 0);
     await clock.advance(1);
     assert.equal(sent.length, 1);
     assert.equal(sent[0].description, 'text 19');
});

test('closing the card (flush) saves at once, without waiting for the pause', async () => {
     const sent: Card[] = [];
     const { clock, queue, edit, dirty } = setupCard(async (c) => void sent.push(c));
     edit({ description: 'half a sentence' });
     await clock.advance(500);
     await queue.flush();
     assert.deepEqual(sent.map((c) => c.description), ['half a sentence']);
     assert.equal(dirty.hasPending(), false);
     // Nothing is left for the timer
     await clock.advance(10_000);
     assert.equal(sent.length, 1);
});

test('closing while the save fails reports it, and the text stays to be saved', async () => {
     const { queue, edit, dirty } = setupCard(async () => {
          throw new Error('offline');
     });
     edit({ description: 'not lost' });
     await assert.rejects(queue.flush());
     assert.equal(dirty.hasPending(), true);
});

test('text typed while a save is in flight stays unsaved and goes out with the next save', async () => {
     const sent: Card[] = [];
     let release: () => void = () => undefined;
     const { clock, edit, dirty } = setupCard((c) => {
          sent.push(c);
          return new Promise<void>((resolve) => (release = resolve));
     });
     edit({ description: 'one' });
     await clock.advance(3000);
     assert.equal(sent.length, 1);
     edit({ description: 'one two' });
     release();
     await settle();
     assert.equal(dirty.hasPending(), true, 'the newer text must not be marked as saved');
     await clock.advance(3000);
     release();
     await settle();
     assert.deepEqual(sent.map((c) => c.description), ['one', 'one two']);
     assert.equal(dirty.hasPending(), false);
});

test('a refetched card does not overwrite fields edited meanwhile, but brings everything else', () => {
     const dirty = new DirtyFields<Card>();
     const local: Card = { title: 'T', description: 'typed locally', priority: null, comments: [] };
     dirty.mark({ description: local.description });
     const fetched: Card = { title: 'Renamed elsewhere', description: 'older text', priority: 'high', comments: ['new comment'] };
     assert.deepEqual(dirty.overlay(fetched, local), { title: 'Renamed elsewhere', description: 'typed locally', priority: 'high', comments: ['new comment'] });

     // The same holds while those fields are being saved
     dirty.beginSave();
     assert.equal(dirty.overlay(fetched, local).description, 'typed locally');
     dirty.endSave(true);
     assert.deepEqual(dirty.overlay(fetched, local), fetched);
     assert.deepEqual(dirty.overlay(fetched, null), fetched);
});

test('a failed save puts its fields back; reset forgets everything', () => {
     const dirty = new DirtyFields<Card>();
     dirty.mark({ title: 'A' });
     dirty.beginSave();
     assert.equal(dirty.hasPending(), false);
     dirty.endSave(false);
     assert.equal(dirty.hasPending(), true);
     dirty.reset();
     assert.equal(dirty.hasPending(), false);
});

test('edit session: text saves of one author within the window share a history entry', () => {
     const now = new Date('2026-12-23T12:00:00Z');
     const ago = (ms: number) => new Date(now.getTime() - ms);
     const base = { now, userId: 'u1', changedFields: ['description'], last: { changed_by: 'u1', changed_fields: ['description'] }, lastActivityAt: ago(4000) };

     assert.equal(continuesEditSession(base), true);
     assert.equal(continuesEditSession({ ...base, changedFields: ['title', 'description'] }), true);
     assert.equal(continuesEditSession({ ...base, lastActivityAt: ago(EDIT_SESSION_MS - 1) }), true);

     assert.equal(continuesEditSession({ ...base, lastActivityAt: ago(EDIT_SESSION_MS + 1) }), false, 'a pause longer than the window starts a new entry');
     assert.equal(continuesEditSession({ ...base, lastActivityAt: null }), false);
     assert.equal(continuesEditSession({ ...base, last: null }), false);
     assert.equal(continuesEditSession({ ...base, userId: 'u2' }), false, 'another author gets an own entry');
     assert.equal(continuesEditSession({ ...base, changedFields: ['description', 'priority'] }), false, 'a non-text change gets an own entry');
     assert.equal(continuesEditSession({ ...base, last: { changed_by: 'u1', changed_fields: ['column_id'] } }), false);
     assert.equal(continuesEditSession({ ...base, last: { changed_by: 'u1', changed_fields: ['restored'] } }), false);
     assert.equal(continuesEditSession({ ...base, changedFields: [] }), false);
});
