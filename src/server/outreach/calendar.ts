/**
 * Time helpers for sending: local weekday and hour in a mailbox's time zone,
 * the Monday-Friday sending window and adding working days.
 *
 * @module server/outreach/calendar
 */

/** Local calendar fields of an instant. */
export interface LocalTime {
     /** 1 = Monday ... 7 = Sunday. */
     weekday: number;
     hour: number;
}

const WEEKDAYS: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

/**
 * @param date - Instant.
 * @param timeZone - IANA zone, e.g. Europe/Warsaw.
 * @returns Weekday and hour in that zone.
 */
export function localTime(date: Date, timeZone: string): LocalTime {
     const parts = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', hour: 'numeric', hourCycle: 'h23' }).formatToParts(date);
     const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
     return { weekday: WEEKDAYS[get('weekday')] ?? 1, hour: Number(get('hour')) % 24 };
}

/**
 * @param date - Instant.
 * @param window - Mailbox window: zone and hours [start, end).
 * @returns Whether a mailbox may send now (Monday-Friday, inside the hours).
 */
export function inSendingWindow(date: Date, window: { timezone: string; window_start_hour: number; window_end_hour: number }): boolean {
     const t = localTime(date, window.timezone);
     return t.weekday <= 5 && t.hour >= window.window_start_hour && t.hour < window.window_end_hour;
}

/**
 * Adds working days (Monday-Friday) to an instant, keeping the time of day.
 * Zero days returns the same instant.
 *
 * @param date - Start.
 * @param days - Working days to add.
 * @param timeZone - Zone used to tell weekends.
 * @returns New instant.
 */
export function addWorkingDays(date: Date, days: number, timeZone: string): Date {
     const out = new Date(date);
     let left = days;
     while (left > 0) {
          out.setTime(out.getTime() + 24 * 3600 * 1000);
          if (localTime(out, timeZone).weekday <= 5) left -= 1;
     }
     return out;
}

/**
 * Stable pseudo-random number in [min, max] derived from a string, so the gap
 * after a message is random-looking but needs no stored state.
 *
 * @param seed - E.g. the id of the last sent message.
 * @param min - Lower bound.
 * @param max - Upper bound.
 * @returns Integer in range.
 */
export function seededBetween(seed: string, min: number, max: number): number {
     let h = 2166136261;
     for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
     const span = Math.max(0, max - min) + 1;
     return min + ((h >>> 0) % span);
}
