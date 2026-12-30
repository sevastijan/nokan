/**
 * Planning a newsletter issue: who it goes to, the hour in Polish time, what
 * stops a plan and the texts shown before and after it. No React, so the
 * rules are tested directly.
 *
 * @module components/Newsletter/issueSchedule
 */

import type { NewsletterAudience } from '@/app/types/newsletterTypes';
import { addDays, localDate } from '@/server/outreach/calendar';
import { WARSAW, formatWarsaw, warsawInstant } from '@/lib/warsawTime';
import { plural } from './issueDraft';

/** Names of the audiences, in the order of the picker. */
const AUDIENCE_LABELS: Array<{ id: NewsletterAudience; label: string }> = [
     { id: 'list', label: 'Lista newslettera' },
     { id: 'consents', label: 'Zgody z kampanii' },
     { id: 'both', label: 'Lista i zgody z kampanii' },
];

/** Hour proposed for a plan. */
const DEFAULT_HOUR = '09:00';

/**
 * @param n - Number of people.
 * @returns "1 osoba", "2 osoby", "5 osób".
 */
const people = (n: number): string => plural(n, 'osoba', 'osoby', 'osób');

/**
 * @param counts - People in each audience now; null before the numbers arrive.
 * @returns Options of the recipients picker, such as "Zgody z kampanii, 2 osoby".
 */
export function audienceOptions(counts: Record<NewsletterAudience, number> | null): Array<{ id: NewsletterAudience; label: string }> {
     return AUDIENCE_LABELS.map(({ id, label }) => ({ id, label: counts ? `${label}, ${people(counts[id])}` : label }));
}

/**
 * @param now - Clock.
 * @returns The hour proposed in the planning window: 09:00 Polish time on the next day.
 */
export function defaultScheduleValue(now: Date): string {
     const day = addDays(localDate(now, WARSAW), 1);
     return `${day.year}-${String(day.month).padStart(2, '0')}-${String(day.day).padStart(2, '0')}T${DEFAULT_HOUR}`;
}

/**
 * @param value - What the date field holds (`YYYY-MM-DDTHH:mm`, Polish time).
 * @param now - Clock.
 * @returns Why the issue cannot be planned for that hour, or null when it can.
 */
export function scheduleProblem(value: string, now: Date): string | null {
     const when = warsawInstant(value);
     if (!when) {
          // A well-formed value one hour later that reads fine means the typed hour was skipped by the clock change
          const m = /^(\d{4}-\d{2}-\d{2})T02:(\d{2})$/.exec(value);
          return m && warsawInstant(`${m[1]}T03:${m[2]}`) ? 'Tej godziny nie ma: tej nocy zegary przechodzą z 2:00 na 3:00' : 'Podaj datę i godzinę';
     }
     return when.getTime() <= now.getTime() ? 'Ta godzina już minęła' : null;
}

/** What the confirmation is about. */
export interface ScheduleSummary {
     subject: string;
     /** People the issue would go to now. */
     recipients: number;
     audience: NewsletterAudience;
     listName: string;
     /** Planned hour; null sends right away. */
     at: Date | null;
}

/**
 * @param s - Subject, number of people, audience, list and hour.
 * @returns The text shown before the issue is sent or planned: how many people and when.
 */
export function scheduleConfirmation(s: ScheduleSummary): string {
     const group = s.audience === 'list' ? `z listy ${s.listName}` : s.audience === 'consents' ? 'ze zgodą z kampanii' : `z listy ${s.listName} i ze zgodą z kampanii`;
     const who = `"${s.subject}" trafi do ${s.recipients} ${s.recipients === 1 ? 'osoby' : 'osób'} ${group}.`;
     return s.at ? `${who} Wyjdzie ${formatWarsaw(s.at)} czasu polskiego. Do tej godziny planowanie można cofnąć.` : `${who} Wyjdzie od razu. Wysłanego wydania nie da się cofnąć ani zmienić.`;
}

/**
 * @param at - Planned hour.
 * @param recipients - People the issue would go to now; null before the number arrives.
 * @returns The line shown on a planned issue.
 */
export function scheduledNotice(at: Date, recipients: number | null): string {
     return [`Wyjdzie ${formatWarsaw(at)} czasu polskiego.`, ...(recipients === null ? [] : [`Dziś na liście odbiorców: ${people(recipients)}.`]), 'Żeby coś zmienić, cofnij planowanie.'].join(' ');
}
