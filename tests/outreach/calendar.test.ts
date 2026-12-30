/**
 * Sending window, working days and seeded gaps (NG-90).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { addWorkingDays, easterSunday, inSendingWindow, localTime, polishHolidays, seededBetween } from '@/server/outreach/calendar';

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

     it('knows the Polish public holidays of a year, movable ones from Easter', () => {
          assert.deepEqual(easterSunday(2026), { year: 2026, month: 4, day: 5 });
          assert.deepEqual(easterSunday(2027), { year: 2027, month: 3, day: 28 });
          assert.deepEqual(polishHolidays(2027), [
               '2027-01-01', '2027-01-06', '2027-03-28', '2027-03-29', '2027-05-01', '2027-05-03', '2027-05-16', '2027-05-27',
               '2027-08-15', '2027-11-01', '2027-11-11', '2027-12-24', '2027-12-25', '2027-12-26',
          ]);
          assert.equal(polishHolidays(2024).includes('2024-12-24'), false); // Christmas Eve is free from 2025
     });

     it('keeps the window closed on Polish public holidays (NG-111)', () => {
          const at9 = (day: string) => new Date(`${day}T08:00:00Z`); // 09:00 in Warsaw in winter
          assert.equal(inSendingWindow(at9('2027-01-01'), WINDOW), false); // New Year, Friday
          assert.equal(inSendingWindow(at9('2027-01-06'), WINDOW), false); // Epiphany, Wednesday
          assert.equal(inSendingWindow(new Date('2027-03-29T07:00:00Z'), WINDOW), false); // Easter Monday, 09:00 CEST
          assert.equal(inSendingWindow(new Date('2027-05-27T07:00:00Z'), WINDOW), false); // Corpus Christi 2027, Thursday
          assert.equal(inSendingWindow(at9('2026-12-24'), WINDOW), false); // Christmas Eve, Thursday
          assert.equal(inSendingWindow(at9('2027-01-04'), WINDOW), true); // ordinary Monday 09:00
     });

     it('sends on a holiday when the campaign switch is off', () => {
          assert.equal(inSendingWindow(new Date('2027-01-06T08:00:00Z'), WINDOW, false), true);
          assert.equal(inSendingWindow(new Date('2027-01-06T08:00:00Z'), WINDOW, true), false);
          assert.equal(inSendingWindow(new Date('2027-01-09T08:00:00Z'), WINDOW, false), false); // Saturday stays closed
     });

     it('adds working days over holidays', () => {
          const wed = new Date('2026-12-30T08:00:00Z');
          // Thu 31.12, [Fri 1.01 holiday, weekend], Mon 4.01, Tue 5.01, [Wed 6.01 holiday], Thu 7.01
          assert.equal(addWorkingDays(wed, 1, 'Europe/Warsaw').toISOString(), '2026-12-31T08:00:00.000Z');
          assert.equal(addWorkingDays(wed, 2, 'Europe/Warsaw').toISOString(), '2027-01-04T08:00:00.000Z');
          assert.equal(addWorkingDays(wed, 4, 'Europe/Warsaw').toISOString(), '2027-01-07T08:00:00.000Z');
          assert.equal(addWorkingDays(wed, 2, 'Europe/Warsaw', false).toISOString(), '2027-01-01T08:00:00.000Z');
     });
});
