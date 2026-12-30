/**
 * Time helpers for sending: local weekday, date and hour in a mailbox's time
 * zone, Polish public holidays, the Monday-Friday sending window and adding
 * working days.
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

/** A calendar day, without a time or a zone. */
export interface CalendarDay {
     year: number;
     /** 1 = January ... 12 = December. */
     month: number;
     day: number;
}

/**
 * @param date - Instant.
 * @param timeZone - IANA zone, e.g. Europe/Warsaw.
 * @returns The calendar day of the instant in that zone.
 */
export function localDate(date: Date, timeZone: string): CalendarDay {
     const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(date);
     const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
     return { year: get('year'), month: get('month'), day: get('day') };
}

/**
 * @param day - Calendar day.
 * @returns The day as YYYY-MM-DD.
 */
export function dayKey(day: CalendarDay): string {
     return `${day.year}-${String(day.month).padStart(2, '0')}-${String(day.day).padStart(2, '0')}`;
}

/**
 * @param day - Calendar day.
 * @param days - Days to add (may be negative).
 * @returns The day that many days later.
 */
export function addDays(day: CalendarDay, days: number): CalendarDay {
     const d = new Date(Date.UTC(day.year, day.month - 1, day.day + days));
     return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

/**
 * @param day - Calendar day.
 * @returns 1 = Monday ... 7 = Sunday.
 */
export function weekdayOf(day: CalendarDay): number {
     return new Date(Date.UTC(day.year, day.month - 1, day.day)).getUTCDay() || 7;
}

/**
 * Easter Sunday of the Gregorian calendar (anonymous "Meeus/Jones/Butcher" algorithm).
 *
 * @param year - Year.
 * @returns The day of Easter Sunday.
 */
export function easterSunday(year: number): CalendarDay {
     const a = year % 19;
     const b = Math.floor(year / 100);
     const c = year % 100;
     const d = Math.floor(b / 4);
     const e = b % 4;
     const f = Math.floor((b + 8) / 25);
     const g = Math.floor((b - f + 1) / 3);
     const h = (19 * a + b - d - g + 15) % 30;
     const i = Math.floor(c / 4);
     const k = c % 4;
     const l = (32 + 2 * e + 2 * i - h - k) % 7;
     const m = Math.floor((a + 11 * h + 22 * l) / 451);
     const month = Math.floor((h + l - 7 * m + 114) / 31);
     const day = ((h + l - 7 * m + 114) % 31) + 1;
     return { year, month, day };
}

/** First year in which Christmas Eve is a public holiday in Poland. */
const CHRISTMAS_EVE_SINCE = 2025;

const holidayCache = new Map<number, string[]>();

/**
 * Public holidays in Poland (days off work by law): nine fixed days, Christmas
 * Eve from 2025 and four days counted from Easter (Easter Sunday and Monday,
 * Pentecost, Corpus Christi).
 *
 * @param year - Year.
 * @returns Days as YYYY-MM-DD, in order.
 */
export function polishHolidays(year: number): string[] {
     const cached = holidayCache.get(year);
     if (cached) return cached;
     const easter = easterSunday(year);
     const fixed: Array<[number, number]> = [[1, 1], [1, 6], [5, 1], [5, 3], [8, 15], [11, 1], [11, 11], [12, 25], [12, 26]];
     if (year >= CHRISTMAS_EVE_SINCE) fixed.push([12, 24]);
     const days = [...fixed.map(([month, day]) => ({ year, month, day })), ...[0, 1, 49, 60].map((offset) => addDays(easter, offset))].map(dayKey).sort();
     holidayCache.set(year, days);
     return days;
}

/**
 * @param day - Calendar day.
 * @returns Whether the day is a public holiday in Poland.
 */
export function isPolishHoliday(day: CalendarDay): boolean {
     return polishHolidays(day.year).includes(dayKey(day));
}

/**
 * @param day - Calendar day.
 * @param skipHolidays - Whether Polish public holidays count as days off.
 * @returns Whether e-mails may go out that day (Monday-Friday, no holiday).
 */
export function isSendingDay(day: CalendarDay, skipHolidays: boolean): boolean {
     return weekdayOf(day) <= 5 && !(skipHolidays && isPolishHoliday(day));
}

/**
 * @param date - Instant.
 * @param window - Mailbox window: zone and hours [start, end).
 * @param skipHolidays - Whether the campaign skips Polish public holidays (its `skip_holidays`).
 * @returns Whether a mailbox may send now (Monday-Friday, no holiday, inside the hours).
 */
export function inSendingWindow(date: Date, window: { timezone: string; window_start_hour: number; window_end_hour: number }, skipHolidays = true): boolean {
     const t = localTime(date, window.timezone);
     if (t.hour < window.window_start_hour || t.hour >= window.window_end_hour) return false;
     return isSendingDay(localDate(date, window.timezone), skipHolidays);
}

/**
 * Adds working days (Monday-Friday, without holidays) to an instant, keeping
 * the time of day. Zero days returns the same instant.
 *
 * @param date - Start.
 * @param days - Working days to add.
 * @param timeZone - Zone used to tell weekends and holidays.
 * @param skipHolidays - Whether Polish public holidays are skipped too.
 * @returns New instant.
 */
export function addWorkingDays(date: Date, days: number, timeZone: string, skipHolidays = true): Date {
     const out = new Date(date);
     let left = days;
     while (left > 0) {
          out.setTime(out.getTime() + 24 * 3600 * 1000);
          if (isSendingDay(localDate(out, timeZone), skipHolidays)) left -= 1;
     }
     return out;
}

/**
 * The instant of a local hour on a calendar day in a zone.
 *
 * @param day - Calendar day.
 * @param hour - Local hour, may carry a fraction (8.5 = 08:30).
 * @param timeZone - IANA zone.
 * @returns The instant.
 */
export function zonedInstant(day: CalendarDay, hour: number, timeZone: string): Date {
     const wall = Date.UTC(day.year, day.month - 1, day.day) + Math.round(hour * 3600) * 1000;
     /** @returns Offset of the zone at an instant, in ms (local minus UTC). */
     const offsetAt = (instant: number): number => {
          const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(instant));
          const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
          return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second')) - Math.floor(instant / 1000) * 1000;
     };
     const guess = wall - offsetAt(wall);
     return new Date(wall - offsetAt(guess));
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
