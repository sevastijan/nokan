/**
 * Day-by-day forecast of a campaign's sending (NG-111): daily limit, sending
 * hours, holidays, weekends, follow-ups and mails already sent today.
 *
 * @module tests/outreach/send-plan
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { planSendDays, type SendPlanInput } from '@/server/outreach/sendPlan';

/** Wednesday 30.12.2026, 08:00 in Warsaw. */
const START = new Date('2026-12-30T07:00:00Z');

/**
 * Input of the card's example: one mailbox, 20 mails a day, 8-16.
 *
 * @param recipients - Recipients waiting for the first mail.
 * @param over - Fields to override.
 * @returns Plan input.
 */
function input(recipients: number, over: Partial<SendPlanInput> = {}): SendPlanInput {
     return {
          now: START,
          timezone: 'Europe/Warsaw',
          mailboxes: [{ daily_limit: 20, window_start_hour: 8, window_end_hour: 16, sent_today: 0 }],
          minGapSeconds: 120,
          maxGapSeconds: 480,
          skipHolidays: true,
          stepDelays: [0],
          queue: Array.from({ length: recipients }, () => ({ step: 0, readyAt: null })),
          ...over,
     };
}

describe('send plan', () => {
     it('81 recipients at 20 a day from 30.12.2026 08:00 end on 7.01.2027, holidays send nothing', () => {
          const plan = planSendDays(input(81));
          assert.deepEqual(plan.days.map((d) => d.count), [20, 20, 0, 20, 20, 0, 1]);
          assert.deepEqual(plan.days.map((d) => d.date), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07']);
          assert.deepEqual(plan.days.map((d) => d.holiday), [false, false, true, false, false, true, false]);
          assert.equal(plan.lastDate, '2027-01-07');
          assert.equal(plan.firstSendAt, '2026-12-30T07:00:00.000Z');
          assert.equal(plan.total, 81);
     });

     it('with the switch off holidays are ordinary days', () => {
          const plan = planSendDays(input(81, { skipHolidays: false }));
          assert.deepEqual(plan.days.map((d) => [d.date, d.count]), [['2026-12-30', 20], ['2026-12-31', 20], ['2027-01-01', 20], ['2027-01-04', 20], ['2027-01-05', 1]]);
          assert.equal(plan.lastDate, '2027-01-05');
     });

     it('starts the next working day when today\'s hours are over, at the opening hour', () => {
          const plan = planSendDays(input(5, { now: new Date('2026-12-30T15:30:00Z') })); // 16:30
          assert.deepEqual(plan.days.map((d) => [d.date, d.count]), [['2026-12-31', 5]]);
          assert.equal(plan.firstSendAt, '2026-12-31T07:00:00.000Z');
     });

     it('counts mails that still hold a place in the rolling limit and the time left in the window', () => {
          const sentToday = planSendDays(input(30, { mailboxes: [{ daily_limit: 20, window_start_hour: 8, window_end_hour: 16, sent_today: 15 }] }));
          assert.deepEqual(sentToday.days.map((d) => d.count), [5, 20, 0, 5]);
          // 15:50: ten minutes left, a mail every 5 minutes on average, so two fit (15:50 and 15:55)
          const late = planSendDays(input(30, { now: new Date('2026-12-30T14:50:00Z') }));
          assert.equal(late.days[0].count, 2);
     });

     it('adds the limits of several mailboxes', () => {
          const plan = planSendDays(input(81, { mailboxes: [{ daily_limit: 20, window_start_hour: 8, window_end_hour: 16, sent_today: 0 }, { daily_limit: 30, window_start_hour: 8, window_end_hour: 16, sent_today: 0 }] }));
          assert.deepEqual(plan.days.map((d) => d.count), [50, 31]);
     });

     it('plans follow-ups after their working days, assuming nobody answers', () => {
          const plan = planSendDays(input(3, { stepDelays: [0, 2] }));
          // first mails on Wed 30.12; two working days later is Mon 4.01 (1.01 is a holiday)
          assert.deepEqual(plan.days.map((d) => [d.date, d.count]), [['2026-12-30', 3], ['2026-12-31', 0], ['2027-01-01', 0], ['2027-01-04', 3]]);
          assert.equal(plan.total, 6);
          assert.equal(plan.lastDate, '2027-01-04');
     });

     it('waits for a recipient whose next mail is due later', () => {
          const plan = planSendDays(input(0, { stepDelays: [0, 3], queue: [{ step: 1, readyAt: new Date('2027-01-05T09:00:00Z') }] }));
          assert.equal(plan.firstSendAt, '2027-01-05T09:00:00.000Z');
          assert.equal(plan.lastDate, '2027-01-05');
          assert.equal(plan.total, 1);
     });

     it('is empty without recipients or without a mailbox that can send', () => {
          assert.deepEqual(planSendDays(input(0)), { days: [], total: 0, firstSendAt: null, lastDate: null, complete: true });
          const noMailbox = planSendDays(input(5, { mailboxes: [] }));
          assert.deepEqual([noMailbox.days, noMailbox.lastDate, noMailbox.complete], [[], null, false]);
          const zeroLimit = planSendDays(input(5, { mailboxes: [{ daily_limit: 0, window_start_hour: 8, window_end_hour: 16, sent_today: 0 }] }));
          assert.equal(zeroLimit.complete, false);
     });
});
