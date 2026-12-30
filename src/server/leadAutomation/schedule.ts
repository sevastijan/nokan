/**
 * When the automatic messages of a lead go out.
 *
 * @module server/leadAutomation/schedule
 */

import { addDays, localDate, localTime, zonedInstant } from '@/server/outreach/calendar';

const TIME_ZONE = 'Europe/Warsaw';
const MINUTE_MS = 60_000;

/** Timing fields of a scenario. */
export interface ScenarioTiming {
     mail_delay_min: number;
     sms_delay_min: number;
     sms_from_hour: number;
     sms_to_hour: number;
}

/**
 * @param at - Wanted moment.
 * @param hours - First hour in which a text message may go out and the hour it may no longer.
 * @returns The same moment, or the next opening of the window when it falls outside.
 */
export function insideSmsHours(at: Date, hours: Pick<ScenarioTiming, 'sms_from_hour' | 'sms_to_hour'>): Date {
     const { hour } = localTime(at, TIME_ZONE);
     if (hour >= hours.sms_from_hour && hour < hours.sms_to_hour) return at;
     const today = localDate(at, TIME_ZONE);
     return zonedInstant(hour < hours.sms_from_hour ? today : addDays(today, 1), hours.sms_from_hour, TIME_ZONE);
}

/**
 * @param timing - Scenario.
 * @returns Shortest time between the e-mail and the text message that mentions it.
 */
export function smsGapMs(timing: ScenarioTiming): number {
     return Math.max(0, timing.sms_delay_min - timing.mail_delay_min) * MINUTE_MS;
}

/**
 * @param timing - Scenario.
 * @param from - Moment the lead came in.
 * @returns Due times of both messages.
 */
export function dueTimes(timing: ScenarioTiming, from: Date): { mail: Date; sms: Date } {
     return {
          mail: new Date(from.getTime() + timing.mail_delay_min * MINUTE_MS),
          sms: insideSmsHours(new Date(from.getTime() + timing.sms_delay_min * MINUTE_MS), timing),
     };
}
