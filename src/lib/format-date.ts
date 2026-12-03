/** Short Polish weekday names used for dates within the coming week. */
const WEEKDAYS_PL = ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'] as const;

/** Short Polish month names (`3 gru`). */
const MONTHS_PL = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'] as const;

/**
 * Whole calendar days between two dates, ignoring the time of day.
 *
 * @param from - Start date.
 * @param to - End date.
 * @returns Positive when `to` is after `from`.
 */
export function calendarDaysBetween(from: Date, to: Date): number {
     const start = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
     const end = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
     return Math.round((end - start) / 86_400_000);
}

/**
 * Formats a date the design-system way: relative within a week (dziś, jutro, wczoraj, wt),
 * otherwise `3 gru`, with the year only when it is not the current one.
 *
 * @param value - Date or ISO string.
 * @param now - Reference "today" (injectable for tests).
 * @returns Human-readable Polish date, or an empty string for invalid input.
 */
export function formatRelativeDate(value: Date | string, now: Date = new Date()): string {
     const date = typeof value === 'string' ? new Date(value) : value;
     if (Number.isNaN(date.getTime())) return '';

     const days = calendarDaysBetween(now, date);
     if (days === 0) return 'dziś';
     if (days === 1) return 'jutro';
     if (days === -1) return 'wczoraj';
     if (days > 1 && days < 7) return WEEKDAYS_PL[date.getDay()];

     const base = `${date.getDate()} ${MONTHS_PL[date.getMonth()]}`;
     return date.getFullYear() === now.getFullYear() ? base : `${base} ${date.getFullYear()}`;
}

/** Urgency of a due date: drives the badge tone (neutral, warning within 24h, danger when overdue). */
export type DueState = 'overdue' | 'soon' | 'later';

/**
 * Classifies a due date relative to now.
 *
 * @param value - Due date or ISO string.
 * @param now - Reference time (injectable for tests).
 * @returns `overdue` before today, `soon` for today and tomorrow, otherwise `later`.
 */
export function getDueState(value: Date | string, now: Date = new Date()): DueState {
     const date = typeof value === 'string' ? new Date(value) : value;
     const days = calendarDaysBetween(now, date);
     if (days < 0) return 'overdue';
     if (days <= 1) return 'soon';
     return 'later';
}
