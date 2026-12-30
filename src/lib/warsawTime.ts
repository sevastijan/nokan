/**
 * Polish wall-clock time for things planned by hand (a newsletter issue):
 * what the person types is an hour in Europe/Warsaw, whatever the zone of
 * their machine or of the server, in winter and in summer time.
 *
 * @module lib/warsawTime
 */

import { localDate, zonedInstant } from '@/server/outreach/calendar';

/** Zone every planned hour is typed and shown in. */
export const WARSAW = 'Europe/Warsaw';

/** Value of a `datetime-local` field: date and hour without a zone. */
const LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/**
 * @param n - Number.
 * @returns The number with at least two digits.
 */
const two = (n: number): string => String(n).padStart(2, '0');

/**
 * Shows an instant the way a `datetime-local` field holds it, in Polish time.
 *
 * @param date - Instant.
 * @returns `YYYY-MM-DDTHH:mm` in Europe/Warsaw.
 */
export function warsawInputValue(date: Date): string {
     const day = localDate(date, WARSAW);
     const parts = new Intl.DateTimeFormat('en-GB', { timeZone: WARSAW, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
     const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
     return `${day.year}-${two(day.month)}-${two(day.day)}T${two(get('hour') % 24)}:${two(get('minute'))}`;
}

/**
 * Reads a date and hour typed in Polish time.
 *
 * @param value - `YYYY-MM-DDTHH:mm`, as a `datetime-local` field gives it.
 * @returns The instant, or null when the value is not a date and hour or the
 * hour does not exist (the night clocks go forward). An hour that happens
 * twice (the night clocks go back) is read as the later one.
 */
export function warsawInstant(value: unknown): Date | null {
     const m = typeof value === 'string' ? LOCAL_RE.exec(value) : null;
     if (!m) return null;
     const [year, month, day, hour, minute] = m.slice(1).map(Number);
     if (hour > 23 || minute > 59) return null;
     const instant = zonedInstant({ year, month, day }, hour + minute / 60, WARSAW);
     // A date such as 30 February or an hour skipped by the clock change does not read back as typed
     return warsawInputValue(instant) === value ? instant : null;
}

/**
 * @param date - Instant.
 * @returns Date and hour in Polish time, e.g. "12 stycznia 2027, 09:00".
 */
export function formatWarsaw(date: Date): string {
     const day = new Intl.DateTimeFormat('pl-PL', { timeZone: WARSAW, day: 'numeric', month: 'long', year: 'numeric' }).format(date);
     return `${day}, ${warsawInputValue(date).slice(11)}`;
}
