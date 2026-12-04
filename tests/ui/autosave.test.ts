/**
 * Tests of the documentation autosave scheduler (pure, fake timers).
 * Run: npm run test:ui
 *
 * @module tests/ui/autosave
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AutosaveQueue, type AutosaveStatus, type AutosaveTimers } from '../../src/lib/autosave';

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

type Doc = { title: string; content: string };

/**
 * @param save - Save implementation
 * @returns Queue, clock and the recorded statuses
 */
function setup(save: (patch: Partial<Doc>) => Promise<void>) {
     const clock = new FakeClock();
     const statuses: AutosaveStatus[] = [];
     const queue = new AutosaveQueue<Doc>({ save, timers: clock, debounceMs: 800, maxWaitMs: 4000, retryMs: [2000, 5000], onStatus: (s) => statuses.push(s) });
     return { clock, statuses, queue };
}

test('title and content changes are merged into one save after a pause', async () => {
     const saves: Partial<Doc>[] = [];
     const { clock, statuses, queue } = setup(async (p) => void saves.push(p));
     queue.update({ content: 'a' });
     queue.update({ title: 'T' });
     queue.update({ content: 'ab' });
     await clock.advance(799);
     assert.equal(saves.length, 0);
     await clock.advance(1);
     assert.deepEqual(saves, [{ content: 'ab', title: 'T' }]);
     assert.deepEqual(statuses, ['dirty', 'saving', 'saved']);
     assert.equal(queue.hasUnsaved(), false);
});

test('continuous typing still saves at the latest after maxWait', async () => {
     const saves: Partial<Doc>[] = [];
     const { clock, queue } = setup(async (p) => void saves.push(p));
     for (let i = 0; i < 20; i++) {
          queue.update({ content: `v${i}` });
          await clock.advance(300);
     }
     // 6 s of typing with 300 ms gaps: maxWait 4 s forces a save before the pause.
     assert.ok(saves.length >= 1);
     assert.equal(saves[0].content, 'v13');
});

test('changes made during a save go into the next save', async () => {
     const saves: Partial<Doc>[] = [];
     let release: () => void = () => undefined;
     const { clock, queue } = setup((p) => {
          saves.push(p);
          return new Promise<void>((resolve) => (release = resolve));
     });
     queue.update({ content: 'one' });
     await clock.advance(800);
     queue.update({ content: 'two' });
     release();
     await clock.advance(800);
     release();
     await settle();
     assert.deepEqual(saves.map((s) => s.content), ['one', 'two']);
});

test('a failed save keeps its fields and retries; newer values win', async () => {
     const saves: Partial<Doc>[] = [];
     let fail = true;
     const { clock, statuses, queue } = setup(async (p) => {
          saves.push(p);
          if (fail) throw new Error('offline');
     });
     queue.update({ title: 'T', content: 'old' });
     await clock.advance(800);
     assert.equal(queue.getStatus(), 'error');
     assert.equal(queue.hasUnsaved(), true);
     queue.update({ content: 'new' });
     fail = false;
     await clock.advance(2000);
     assert.deepEqual(saves.at(-1), { title: 'T', content: 'new' });
     assert.equal(statuses.at(-1), 'saved');
});

test('flush saves immediately and reports failure', async () => {
     const saves: Partial<Doc>[] = [];
     const { queue } = setup(async (p) => void saves.push(p));
     queue.update({ content: 'x' });
     await queue.flush();
     assert.deepEqual(saves, [{ content: 'x' }]);

     const failing = setup(async () => {
          throw new Error('500');
     }).queue;
     failing.update({ content: 'y' });
     await assert.rejects(failing.flush());
     assert.deepEqual(failing.peek(), { content: 'y' });
});
