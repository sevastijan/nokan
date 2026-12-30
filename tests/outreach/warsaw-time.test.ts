/**
 * Polish wall-clock time of a planned newsletter issue (NG-116): the hour the
 * sender types is read in Europe/Warsaw in winter and summer, across both
 * clock changes, and shown back the same way.
 * Run: npm run test:outreach
 *
 * @module tests/outreach/warsaw-time
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatWarsaw, warsawInputValue, warsawInstant } from '@/lib/warsawTime';

describe('warsaw time', () => {
     it('reads a typed hour as Polish time in winter and in summer', () => {
          assert.equal(warsawInstant('2027-01-12T09:00')?.toISOString(), '2027-01-12T08:00:00.000Z');
          assert.equal(warsawInstant('2027-07-01T09:00')?.toISOString(), '2027-07-01T07:00:00.000Z');
     });

     it('keeps 09:00 at 09:00 on both sides of each clock change', () => {
          // Clocks go forward on 28 March 2027 and back on 31 October 2027
          assert.equal(warsawInstant('2027-03-27T09:00')?.toISOString(), '2027-03-27T08:00:00.000Z');
          assert.equal(warsawInstant('2027-03-28T09:00')?.toISOString(), '2027-03-28T07:00:00.000Z');
          assert.equal(warsawInstant('2027-10-30T09:00')?.toISOString(), '2027-10-30T07:00:00.000Z');
          assert.equal(warsawInstant('2027-10-31T09:00')?.toISOString(), '2027-10-31T08:00:00.000Z');
     });

     it('refuses an hour that does not exist and picks one instant for an hour that happens twice', () => {
          assert.equal(warsawInstant('2027-03-28T02:30'), null);
          assert.equal(warsawInstant('2027-03-28T03:00')?.toISOString(), '2027-03-28T01:00:00.000Z');
          // 02:30 on 31 October happens twice; the later one (winter time) is taken
          assert.equal(warsawInstant('2027-10-31T02:30')?.toISOString(), '2027-10-31T01:30:00.000Z');
     });

     it('refuses anything that is not a date and an hour', () => {
          for (const bad of ['', '2027-01-12', '2027-02-30T09:00', '2027-13-01T09:00', '2027-01-12T24:00', '2027-01-12T09:60', '2027-01-12T09:00:00Z', '12.01.2027 09:00']) assert.equal(warsawInstant(bad), null, bad);
          assert.equal(warsawInstant(null), null);
          assert.equal(warsawInstant(20270112), null);
     });

     it('shows an instant in Polish time whatever the zone of the machine', () => {
          assert.equal(warsawInputValue(new Date('2027-01-12T08:00:00Z')), '2027-01-12T09:00');
          assert.equal(warsawInputValue(new Date('2027-07-01T22:30:00Z')), '2027-07-02T00:30');
          assert.equal(formatWarsaw(new Date('2027-01-12T08:00:00Z')), '12 stycznia 2027, 09:00');
          assert.equal(formatWarsaw(new Date('2027-07-01T07:05:00Z')), '1 lipca 2027, 09:05');
          // The round trip holds across the clock change
          for (const typed of ['2027-03-28T09:00', '2027-10-31T09:00', '2027-10-31T01:15']) assert.equal(warsawInputValue(warsawInstant(typed)!), typed);
     });
});
