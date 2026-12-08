/**
 * Sending window, working days and seeded gaps (NG-90).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { addWorkingDays, inSendingWindow, localTime, seededBetween } from '@/server/outreach/calendar';

const WINDOW = { timezone: 'Europe/Warsaw', window_start_hour: 8, window_end_hour: 16 };

describe('calendar', () => {
     it('reads local weekday and hour', () => {
          assert.deepEqual(localTime(new Date('2026-12-07T09:00:00Z'), 'Europe/Warsaw'), { weekday: 1, hour: 10 });
          assert.deepEqual(localTime(new Date('2026-07-06T22:30:00Z'), 'Europe/Warsaw'), { weekday: 2, hour: 0 });
     });

     it('sends only Monday-Friday inside the hours', () => {
          assert.equal(inSendingWindow(new Date('2026-12-07T07:00:00Z'), WINDOW), true); // Mon 08:00
          assert.equal(inSendingWindow(new Date('2026-12-07T06:59:00Z'), WINDOW), false); // Mon 07:59
          assert.equal(inSendingWindow(new Date('2026-12-07T15:00:00Z'), WINDOW), false); // Mon 16:00
          assert.equal(inSendingWindow(new Date('2026-12-12T09:00:00Z'), WINDOW), false); // Sat
     });

     it('adds working days over weekends', () => {
          const fri = new Date('2026-12-11T09:00:00Z');
          assert.equal(addWorkingDays(fri, 1, 'Europe/Warsaw').toISOString(), '2026-12-14T09:00:00.000Z');
          assert.equal(addWorkingDays(fri, 5, 'Europe/Warsaw').toISOString(), '2026-12-18T09:00:00.000Z');
          assert.equal(addWorkingDays(fri, 0, 'Europe/Warsaw').toISOString(), fri.toISOString());
     });

     it('gives stable gaps within bounds', () => {
          const values = ['a', 'b', 'c', 'd', 'e'].map((s) => seededBetween(s, 120, 480));
          assert.ok(values.every((v) => v >= 120 && v <= 480));
          assert.equal(seededBetween('a', 120, 480), values[0]);
          assert.ok(new Set(values).size > 1);
     });
});
