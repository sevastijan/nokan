/**
 * Forecast of a campaign's sending, day by day: how many e-mails leave on each
 * working day and when the last one goes. A pure function of the mailboxes'
 * daily limits and hours, the gap between e-mails, holidays and the queue; it
 * assumes that nobody answers, so every follow-up is counted.
 *
 * @module server/outreach/sendPlan
 */

import { addDays, dayKey, isPolishHoliday, isSendingDay, localDate, weekdayOf, zonedInstant, type CalendarDay } from './calendar';

/** Longest forecast, in calendar days. */
const MAX_DAYS = 400;

/** What a mailbox can send in a day. */
export interface PlanMailbox {
     daily_limit: number;
     window_start_hour: number;
     window_end_hour: number;
     /**
      * E-mails that still count against the limit when today's hours end: those
      * sent later than 24 hours before today's closing hour. The scheduler's
      * limit is a rolling 24 hours, so older e-mails free their place during the day.
      */
     sent_today: number;
}

/** One recipient waiting for an e-mail. */
export interface PlanQueueItem {
     /** Position of the next e-mail (0 = the first one). */
     step: number;
     /** When the next e-mail is due; null when it may go at once. */
     readyAt: Date | null;
}

/** Input of {@link planSendDays}. */
export interface SendPlanInput {
     now: Date;
     /** Zone of the calendar (the mailboxes' zone). */
     timezone: string;
     /** Active mailboxes of the campaign's pool. */
     mailboxes: PlanMailbox[];
     minGapSeconds: number;
     maxGapSeconds: number;
     /** Whether Polish public holidays send nothing. */
     skipHolidays: boolean;
     /** Working days before each e-mail of the campaign, by position (the first is 0). */
     stepDelays: number[];
     /** Recipients that still get e-mails. */
     queue: PlanQueueItem[];
}

/** One day of the forecast. */
export interface SendPlanDay {
     /** YYYY-MM-DD in the plan's zone. */
     date: string;
     count: number;
     /** A public holiday on a weekday: nothing goes out. */
     holiday: boolean;
}

/** Forecast of a campaign. */
export interface SendPlan {
     /** Weekdays from the first sending day to the last; weekends are left out. */
     days: SendPlanDay[];
     /** E-mails in the forecast. */
     total: number;
     /** When the first e-mail goes (ISO), or null when nothing is planned. */
     firstSendAt: string | null;
     /** Day of the last e-mail (YYYY-MM-DD), or null. */
     lastDate: string | null;
     /** False when part of the queue could not be planned (no mailbox can send, or the horizon ended). */
     complete: boolean;
}

/** A queued recipient during the simulation. */
interface Waiting {
     step: number;
     /** Earliest instant of the next e-mail (ms), 0 = at once. */
     readyAt: number;
     /** Index of the working day from which a follow-up may go; null for items of the input. */
     readyWorkDay: number | null;
}

/**
 * How many e-mails the mailboxes can send between `from` and the end of their
 * hours on a day.
 *
 * @param mailboxes - Active mailboxes.
 * @param day - The day.
 * @param from - Earliest instant (ms); the opening hour when earlier.
 * @param input - Plan input (zone, gaps).
 * @param today - Whether the day is the day of `now` (e-mails already sent count against the limit).
 * @returns Capacity and the instant of the first e-mail (null when nothing fits).
 */
function capacityOf(mailboxes: PlanMailbox[], day: CalendarDay, from: number, input: SendPlanInput, today: boolean): { count: number; first: number | null } {
     const averageGap = Math.max(1, (input.minGapSeconds + input.maxGapSeconds) / 2);
     let count = 0;
     let first: number | null = null;
     for (const mb of mailboxes) {
          const open = Math.max(from, zonedInstant(day, mb.window_start_hour, input.timezone).getTime());
          const close = zonedInstant(day, mb.window_end_hour, input.timezone).getTime();
          const seconds = (close - open) / 1000;
          if (seconds <= 0) continue;
          const byHours = Math.floor((seconds - 1) / averageGap) + 1;
          const byLimit = Math.max(0, mb.daily_limit - (today ? mb.sent_today : 0));
          const fits = Math.min(byHours, byLimit);
          if (fits <= 0) continue;
          count += fits;
          first = first === null ? open : Math.min(first, open);
     }
     return { count, first };
}

/**
 * Plans the queue over the coming days.
 *
 * First e-mails go before follow-ups, as in the scheduler. A follow-up becomes
 * due the configured number of working days after the previous e-mail.
 *
 * @param input - Mailboxes, gaps, holidays switch and the queue.
 * @returns E-mails per weekday and the date of the last one.
 */
export function planSendDays(input: SendPlanInput): SendPlan {
     let waiting: Waiting[] = input.queue.filter((q) => q.step < input.stepDelays.length).map((q) => ({ step: q.step, readyAt: q.readyAt?.getTime() ?? 0, readyWorkDay: null }));
     const days: SendPlanDay[] = [];
     let total = 0;
     let firstSendAt: number | null = null;
     const today = localDate(input.now, input.timezone);
     let workDay = 0;

     for (let offset = 0; offset < MAX_DAYS && waiting.length > 0; offset++) {
          const day = addDays(today, offset);
          if (weekdayOf(day) > 5) continue;
          const sending = isSendingDay(day, input.skipHolidays);
          let count = 0;
          if (sending) {
               const from = offset === 0 ? input.now.getTime() : 0;
               const dayEnd = zonedInstant(addDays(day, 1), 0, input.timezone).getTime();
               const due = waiting.filter((w) => (w.readyWorkDay === null ? w.readyAt < dayEnd : w.readyWorkDay <= workDay)).sort((a, b) => Number(a.step > 0) - Number(b.step > 0) || a.readyAt - b.readyAt);
               const earliest = due.reduce((min, w) => Math.min(min, w.readyAt), Infinity);
               const capacity = capacityOf(input.mailboxes, day, Math.max(from, Number.isFinite(earliest) ? earliest : 0), input, offset === 0);
               const sent = due.slice(0, capacity.count);
               count = sent.length;
               if (count > 0 && firstSendAt === null) firstSendAt = capacity.first;
               const done = new Set(sent);
               waiting = waiting.filter((w) => !done.has(w));
               for (const w of sent) {
                    const next = w.step + 1;
                    if (next < input.stepDelays.length) waiting.push({ step: next, readyAt: 0, readyWorkDay: workDay + Math.max(1, input.stepDelays[next]) });
               }
               workDay += 1;
          }
          total += count;
          if (days.length > 0 || count > 0) days.push({ date: dayKey(day), count, holiday: input.skipHolidays && isPolishHoliday(day) });
     }

     while (days.length > 0 && days[days.length - 1].count === 0) days.pop();
     return {
          days,
          total,
          firstSendAt: firstSendAt === null ? null : new Date(firstSendAt).toISOString(),
          lastDate: days.length > 0 ? days[days.length - 1].date : null,
          complete: waiting.length === 0,
     };
}
