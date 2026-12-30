/**
 * Pure logic of a campaign's sending tab: the "Zanim ruszy" checklist, what
 * blocks the start, the question asked before the start, the wording of the
 * day-by-day plan and the gap presets.
 *
 * @module app/components/Outreach/sendChecklist
 */

import type { OutreachSendPlan, OutreachSendReadiness } from '@/app/types/outreachTypes';
import { campaignTabHref } from './campaignTabs';
import { formatDateTime } from './shared';

/** State of a checklist item: done, worth a look, not done yet, or stopping the start. */
export type ChecklistState = 'ok' | 'warning' | 'todo' | 'blocker';

/** The button of a checklist item, which leads to the fix. */
export type ChecklistAction =
     | { kind: 'goto'; label: string; href: string }
     | { kind: 'test'; label: string }
     | { kind: 'dkim'; label: string; domain: string };

/** One row of the checklist. */
export interface ChecklistItem {
     id: string;
     state: ChecklistState;
     title: string;
     detail: string;
     action?: ChecklistAction;
}

/** What the checklist is built from. */
export interface ChecklistInput {
     workspaceId: string;
     sequenceId: string;
     /** Number of mails in the campaign. */
     steps: number;
     /** Recipients with an empty field that a mail uses. */
     missing: number;
     /** Whether the caller is an admin of the space (may open its settings). */
     admin: boolean;
     readiness: OutreachSendReadiness;
}

/** Gap presets of the settings, in seconds. */
export const GAP_PRESETS = {
     '2-8': { min: 120, max: 480, label: 'Losowo 2–8 minut' },
     '5-15': { min: 300, max: 900, label: 'Losowo 5–15 minut' },
} as const;

/** Value of the gap select. */
export type GapPreset = keyof typeof GAP_PRESETS | 'custom';

const WEEKDAY_SHORT = ['pon', 'wt', 'śr', 'czw', 'pt', 'sob', 'niedz'];
const WEEKDAY_ON = ['w poniedziałek', 'we wtorek', 'w środę', 'w czwartek', 'w piątek', 'w sobotę', 'w niedzielę'];
const MONTH_SHORT = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
const MONTH_OF = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];

/**
 * Picks the Polish form for a number: 1, then 2-4 (but not 12-14), then the rest.
 *
 * @param count - Number.
 * @param one - Form for 1, e.g. "mail".
 * @param few - Form for 2-4, 22-24, ..., e.g. "maile".
 * @param many - Form for everything else, e.g. "maili".
 * @returns The form that fits.
 */
export function plural(count: number, one: string, few: string, many: string): string {
     if (count === 1) return one;
     const last = count % 10;
     const lastTwo = count % 100;
     return last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? few : many;
}

/**
 * @param count - Number of recipients.
 * @param verbs - The verb for one, for 2-4 and for the rest, e.g. ["ma", "mają", "ma"].
 * @returns E.g. "1 odbiorca ma", "2 odbiorcy mają", "5 odbiorców ma"; without verbs just the noun.
 */
function recipientsLabel(count: number, verbs?: [string, string, string]): string {
     const noun = `${count} ${plural(count, 'odbiorca', 'odbiorcy', 'odbiorców')}`;
     return verbs ? `${noun} ${plural(count, ...verbs)}` : noun;
}

/**
 * @param date - Day as YYYY-MM-DD.
 * @returns Day of the month, month index and weekday index (0 = Monday).
 */
function dayParts(date: string): { day: number; month: number; weekday: number } {
     const [year, month, day] = date.split('-').map(Number);
     return { day, month: month - 1, weekday: (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7 };
}

/**
 * @param date - Day as YYYY-MM-DD.
 * @returns E.g. "w czwartek 7 stycznia".
 */
function onDay(date: string): string {
     const p = dayParts(date);
     return `${WEEKDAY_ON[p.weekday]} ${p.day} ${MONTH_OF[p.month]}`;
}

/**
 * Local day and time of an instant in a zone.
 *
 * @param iso - Instant.
 * @param timeZone - IANA zone.
 * @returns Day as YYYY-MM-DD and time as H:MM.
 */
function localParts(iso: string, timeZone: string): { date: string; time: string } {
     const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso));
     const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
     return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${Number(get('hour')) % 24}:${get('minute')}` };
}

/**
 * Builds the checklist. Only a campaign without a mail or without an active
 * mailbox cannot start (the server refuses it too); everything else is advice.
 *
 * @param input - Campaign, recipients with gaps and the server's readiness.
 * @returns Rows in display order.
 */
export function buildChecklist(input: ChecklistInput): ChecklistItem[] {
     const { workspaceId, sequenceId, steps, missing, admin, readiness } = input;
     const goto = (label: string, tab: Parameters<typeof campaignTabHref>[2]): ChecklistAction => ({ kind: 'goto', label, href: campaignTabHref(workspaceId, sequenceId, tab) });
     const items: ChecklistItem[] = [];

     if (steps === 0) items.push({ id: 'mails', state: 'blocker', title: 'Kampania nie ma jeszcze żadnego maila', detail: 'Bez treści nie ma czego wysłać.', action: goto('Napisz mail', 'maile') });
     if (readiness.mailboxes.pool === 0) {
          items.push({ id: 'mailbox', state: 'blocker', title: 'Wybierz skrzynkę, z której ma iść wysyłka', detail: 'Zaznacz ją niżej, w ustawieniach wysyłki.' });
     } else if (readiness.mailboxes.active === 0) {
          items.push({ id: 'mailbox', state: 'blocker', title: 'Żadna skrzynka z puli nie jest aktywna', detail: 'Połącz skrzynkę ponownie albo wybierz inną.', action: { kind: 'goto', label: 'Skrzynki', href: `/outreach/${workspaceId}?tab=mailboxes` } });
     }

     if (missing > 0) {
          items.push({ id: 'fields', state: 'warning', title: `${recipientsLabel(missing, ['ma', 'mają', 'ma'])} puste pola`, detail: 'Wysyłka do nich poczeka, aż uzupełnisz pola użyte w mailach. Plan dni liczy ich tak, jakby pola były pełne.', action: goto('Uzupełnij', 'odbiorcy') });
     } else {
          items.push({ id: 'fields', state: 'ok', title: 'Wszyscy odbiorcy mają komplet pól', detail: 'Każde pole użyte w mailach ma wartość.' });
     }

     for (const d of readiness.domains) {
          if (d.dkim) items.push({ id: `dkim:${d.domain}`, state: 'ok', title: `Domena ${d.domain} ma klucz DKIM`, detail: 'Serwer odbiorcy potwierdzi, że mail wyszedł z tej domeny.' });
          else items.push({ id: `dkim:${d.domain}`, state: 'warning', title: `Domena ${d.domain} nie ma klucza DKIM`, detail: 'Maile wyjdą, ale częściej trafią do spamu.', action: { kind: 'dkim', label: 'Jak dodać', domain: d.domain } });
     }

     if (readiness.test_sent_at) items.push({ id: 'test', state: 'ok', title: 'Test do siebie wysłany', detail: `Ostatnio ${formatDateTime(readiness.test_sent_at)}.` });
     else items.push({ id: 'test', state: 'todo', title: 'Test do siebie jeszcze nie wysłany', detail: 'Zobaczysz mail tak, jak zobaczy go odbiorca.', action: { kind: 'test', label: 'Wyślij test' } });

     const { queued, blocked } = readiness.recipients;
     if (queued === 0) {
          items.push({ id: 'recipients', state: 'warning', title: 'Nikt nie czeka na maile', detail: blocked > 0 ? 'Wszyscy odbiorcy są wypisani, odmówili albo są na liście blokad.' : 'Dodaj odbiorców, zanim uruchomisz wysyłkę.', action: goto('Odbiorcy', 'odbiorcy') });
     } else {
          items.push({
               id: 'recipients',
               state: 'ok',
               title: blocked === 0 ? `${recipientsLabel(queued)}, nikt nie jest na liście blokad` : `${recipientsLabel(queued, ['dostanie', 'dostaną', 'dostanie'])} maile, ${blocked} pominiemy`,
               detail: 'Wypisani i odmowy odpadają automatycznie.',
          });
     }

     const { legal_footer: legal, privacy_url: privacy } = readiness.footer;
     if (legal && privacy) {
          items.push({ id: 'footer', state: 'ok', title: 'Stopka prawna i link wypisu są w każdym mailu', detail: 'Link wypisu dodajemy sami pod każdym mailem.' });
     } else {
          const title = !legal && !privacy ? 'Brak stopki prawnej i adresu polityki prywatności' : !legal ? 'Brak stopki prawnej' : 'Brak adresu polityki prywatności';
          const detail = 'Link wypisu jest w każdym mailu, ale odbiorca nie zobaczy, kto do niego pisze i na jakiej podstawie.';
          // Only admins see the settings of a space
          if (admin) items.push({ id: 'footer', state: 'warning', title, detail, action: { kind: 'goto', label: 'Uzupełnij', href: `/outreach/${workspaceId}?tab=settings` } });
          else items.push({ id: 'footer', state: 'warning', title, detail: `${detail} Uzupełni to admin przestrzeni.` });
     }
     return items;
}

/**
 * @param items - Checklist.
 * @returns Whether the campaign may start (no blocker).
 */
export function canStart(items: ChecklistItem[]): boolean {
     return items.every((i) => i.state !== 'blocker');
}

/**
 * @param items - Checklist.
 * @returns Titles of the rows that stop the start.
 */
export function blockers(items: ChecklistItem[]): string[] {
     return items.filter((i) => i.state === 'blocker').map((i) => i.title);
}

/**
 * @param items - Checklist.
 * @returns Number of rows that are not done.
 */
export function openCount(items: ChecklistItem[]): number {
     return items.filter((i) => i.state !== 'ok').length;
}

/**
 * @param items - Checklist.
 * @returns Heading note, e.g. "3 rzeczy do sprawdzenia".
 */
export function checklistSummary(items: ChecklistItem[]): string {
     const open = openCount(items);
     if (open === 0) return 'Wszystko gotowe';
     return `${open} ${open === 1 ? 'rzecz' : 'rzeczy'} do sprawdzenia`;
}

/**
 * Wording of the question asked before the start.
 *
 * @param readiness - Readiness, once loaded.
 * @returns Title with the number of recipients and a sentence with the dates.
 */
export function startConfirmation(readiness: OutreachSendReadiness | undefined): { title: string; body: string } {
     if (!readiness) return { title: 'Uruchomić wysyłkę?', body: 'Maile zaczną wychodzić w najbliższych godzinach wysyłki.' };
     const count = readiness.recipients.queued;
     if (count === 0) return { title: 'Uruchomić wysyłkę?', body: 'Nikt nie czeka teraz na maile. Wysyłka ruszy, gdy dodasz odbiorców.' };
     const title = `Uruchomić wysyłkę do ${count === 1 ? '1 odbiorcy' : `${count} odbiorców`}?`;
     const { firstSendAt, lastDate } = readiness.plan;
     if (!firstSendAt || !lastDate) return { title, body: 'Maile zaczną wychodzić w najbliższych godzinach wysyłki.' };
     const first = localParts(firstSendAt, readiness.timezone);
     return { title, body: `Pierwsze maile wyjdą ${onDay(first.date)} o ${first.time}, ostatni ${onDay(lastDate)}.` };
}

/**
 * First sentence of the plan card.
 *
 * @param plan - Forecast.
 * @param timeZone - Zone of the plan.
 * @param draft - Whether the campaign has not started yet.
 * @returns E.g. "Start w środę o 8:00, ostatni mail w czwartek 7 stycznia."; null when nothing is planned.
 */
export function planHeadline(plan: OutreachSendPlan, timeZone: string, draft = true): string | null {
     if (!plan.firstSendAt || !plan.lastDate) return null;
     if (!draft) return `Ostatni mail ${onDay(plan.lastDate)}.`;
     const first = localParts(plan.firstSendAt, timeZone);
     return `Start ${WEEKDAY_ON[dayParts(first.date).weekday]} o ${first.time}, ostatni mail ${onDay(plan.lastDate)}.`;
}

/**
 * Rows of the plan card.
 *
 * @param plan - Forecast.
 * @returns Per day: short label ("śr 30 gru"), count, bar width in percent of the busiest day, holiday flag.
 */
export function planRows(plan: OutreachSendPlan): Array<{ date: string; label: string; count: number; percent: number; holiday: boolean }> {
     const max = Math.max(1, ...plan.days.map((d) => d.count));
     return plan.days.map((d) => {
          const p = dayParts(d.date);
          return { date: d.date, label: `${WEEKDAY_SHORT[p.weekday]} ${p.day} ${MONTH_SHORT[p.month]}`, count: d.count, percent: Math.round((d.count / max) * 100), holiday: d.holiday };
     });
}

/**
 * @param minSeconds - Shortest gap.
 * @param maxSeconds - Longest gap.
 * @returns The preset these values are, or "custom".
 */
export function gapPreset(minSeconds: number, maxSeconds: number): GapPreset {
     for (const [id, preset] of Object.entries(GAP_PRESETS)) if (preset.min === minSeconds && preset.max === maxSeconds) return id as GapPreset;
     return 'custom';
}
