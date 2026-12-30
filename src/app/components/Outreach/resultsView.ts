/**
 * How the results of a campaign are worded and drawn: the groups of the bar,
 * the events of "Co się wydarzyło" and short dates. Pure, so the results tab
 * and the campaign list share it and tests can read it.
 *
 * @module app/components/Outreach/resultsView
 */

import type { OutreachCampaignResults, OutreachRecipientGroup, OutreachResultEvent, OutreachSequenceStatus } from '@/app/types/outreachTypes';

/** A group of recipients as the bar and its legend show it. */
export interface GroupView {
     group: OutreachRecipientGroup;
     label: string;
     /** Tailwind class of the bar segment. */
     color: string;
     /** Tailwind classes of the legend dot. */
     dot: string;
}

/** Groups in the order of the bar; the queue is the empty rest of the track. */
export const GROUP_VIEWS: GroupView[] = [
     { group: 'consent', label: 'Zgoda', color: 'bg-accent', dot: 'bg-accent' },
     { group: 'reply', label: 'Odpowiedź do obsłużenia', color: 'bg-info', dot: 'bg-info' },
     { group: 'blocked', label: 'Odmowa, wypis, odbicie', color: 'bg-danger', dot: 'bg-danger' },
     { group: 'sent', label: 'Wysłane, bez odpowiedzi', color: 'bg-fg-muted', dot: 'bg-fg-muted' },
     { group: 'queued', label: 'Czeka w kolejce', color: 'bg-bg-active', dot: 'border border-fg-subtle' },
];

/** One filled part of the bar. */
export interface BarSegment extends GroupView {
     count: number;
     /** Share of all recipients, 0-100. */
     percent: number;
}

/**
 * Filled parts of the bar: every group with recipients except the queue.
 *
 * @param results - Numbers of the campaign.
 * @returns Segments in display order.
 */
export function barSegments(results: OutreachCampaignResults): BarSegment[] {
     if (results.total === 0) return [];
     return GROUP_VIEWS.filter((g) => g.group !== 'queued' && results.groups[g.group] > 0).map((g) => ({ ...g, count: results.groups[g.group], percent: (results.groups[g.group] / results.total) * 100 }));
}

/**
 * @param status - Campaign status.
 * @returns Whether the campaign has not started, so there are no results to show yet.
 */
export function beforeStart(status: OutreachSequenceStatus): boolean {
     return status === 'draft';
}

/** Sentence shown instead of the numbers before the start. */
export const BEFORE_START_TEXT = 'Wyniki pojawią się po starcie kampanii.';

/** Wording and badge of each event kind. */
export const EVENT_VIEW: Record<OutreachResultEvent['kind'], { event: string; state: string; tone: 'accent' | 'info' | 'danger' | 'neutral' }> = {
     consent: { event: 'zgoda na ofertę', state: 'zgoda', tone: 'accent' },
     reply: { event: 'odpowiedź', state: 'do obsłużenia', tone: 'info' },
     refused: { event: 'odmowa', state: 'zablokowany', tone: 'neutral' },
     unsubscribed: { event: 'wypis z listy', state: 'wypisany', tone: 'neutral' },
     bounced: { event: 'mail nie doszedł', state: 'odbicie', tone: 'danger' },
     blocked: { event: 'na liście blokad', state: 'zablokowany', tone: 'neutral' },
     failed: { event: 'wysyłka nie powiodła się', state: 'błąd wysyłki', tone: 'danger' },
     no_email: { event: 'kontakt nie ma adresu e-mail', state: 'bez maila', tone: 'neutral' },
     no_consent: { event: 'brak zgody na ofertę', state: 'bez maila', tone: 'neutral' },
};

/**
 * @param date - Moment.
 * @param timeZone - IANA zone; the browser's when left out.
 * @returns Calendar day as YYYY-MM-DD in that zone.
 */
function dayKey(date: Date, timeZone?: string): string {
     return date.toLocaleDateString('sv-SE', { timeZone });
}

/**
 * Short Polish time of an event or a planned mail: "dziś 9:12", "jutro 8:00",
 * "wczoraj 15:22", a weekday within a week, otherwise the date.
 *
 * @param iso - Timestamp.
 * @param now - Current time.
 * @param timeZone - IANA zone; the browser's when left out.
 * @returns The text, or an empty string without a timestamp.
 */
export function formatWhen(iso: string | null | undefined, now: Date = new Date(), timeZone?: string): string {
     if (!iso) return '';
     const date = new Date(iso);
     const time = date.toLocaleTimeString('pl-PL', { hour: 'numeric', minute: '2-digit', timeZone });
     const days = Math.round((Date.parse(dayKey(date, timeZone)) - Date.parse(dayKey(now, timeZone))) / 86_400_000);
     if (days === 0) return `dziś ${time}`;
     if (days === 1) return `jutro ${time}`;
     if (days === -1) return `wczoraj ${time}`;
     if (Math.abs(days) < 7) return `${date.toLocaleDateString('pl-PL', { weekday: 'short', timeZone }).replace('.', '')} ${time}`;
     return `${date.toLocaleDateString('pl-PL', { day: 'numeric', month: 'short', timeZone })} ${time}`;
}

/** Polish weekdays in the form used after "w" ("we" for Tuesday and Wednesday is handled below). */
const WEEKDAY_ACCUSATIVE = ['niedzielę', 'poniedziałek', 'wtorek', 'środę', 'czwartek', 'piątek', 'sobotę'];

/**
 * Day of the last planned mail as a phrase: "w czwartek 7 stycznia".
 *
 * @param date - Calendar day, YYYY-MM-DD.
 * @returns The phrase.
 */
export function formatEndDay(date: string): string {
     const day = new Date(`${date}T12:00:00Z`);
     const weekday = WEEKDAY_ACCUSATIVE[day.getUTCDay()];
     return `${weekday === 'wtorek' ? 'we' : 'w'} ${weekday} ${day.toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', timeZone: 'UTC' })}`;
}
