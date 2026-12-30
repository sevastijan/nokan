/**
 * Pure rules of the leads workspace: when a lead is due, how the queue is grouped and sorted,
 * and which dates the "next step" buttons offer. No I/O, so both the server and the UI use them.
 *
 * @module lib/leads
 */
import type { ContactOutcome, CrmContact, CrmDeal, CrmDealStage } from '@/app/types/crmTypes';
import { calendarDaysBetween, formatRelativeDate } from './format-date';

/** Time zone the workspace works in. */
const WORK_TIME_ZONE = 'Europe/Warsaw';

/** Stages of an open deal in their order, with the names shown in the app. */
export const OPEN_STAGES: ReadonlyArray<{ id: CrmDealStage; label: string }> = [
     { id: 'lead', label: 'Nowy' },
     { id: 'qualification', label: 'Rozmowa' },
     { id: 'proposal', label: 'Oferta' },
     { id: 'negotiation', label: 'Negocjacje' },
];

/** Group of the leads queue. */
export type LeadGroupId = 'today' | 'soon' | 'later' | 'none';

/** Titles of the queue groups, in display order. */
export const LEAD_GROUPS: ReadonlyArray<{ id: LeadGroupId; title: string }> = [
     { id: 'today', title: 'Dziś' },
     { id: 'soon', title: 'Najbliższe dni' },
     { id: 'later', title: 'Później' },
     { id: 'none', title: 'Bez następnego kroku' },
];

/** A date offered by a "next step" button. */
export interface NextStepOption {
     label: string;
     at: Date;
}

/**
 * @param dealId - Deal.
 * @returns Path inside the app that opens the deal.
 */
export function dealPath(dealId: string): string {
     return `/crm?deal=${encodeURIComponent(dealId)}`;
}

/**
 * Last moment of the given day in the workspace time zone, whatever zone the code runs in.
 *
 * @param now - Any moment of the day.
 * @returns 23:59:59.999 of that day in Warsaw.
 */
export function endOfDay(now: Date): Date {
     const parts = new Intl.DateTimeFormat('en-GB', { timeZone: WORK_TIME_ZONE, hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(now);
     const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
     const elapsed = ((get('hour') * 60 + get('minute')) * 60 + get('second')) * 1000 + now.getMilliseconds();
     return new Date(now.getTime() - elapsed + 86_400_000 - 1);
}

/**
 * @param deal - Deal.
 * @returns Whether the deal is neither won nor lost.
 */
export function isOpenDeal(deal: Pick<CrmDeal, 'stage'>): boolean {
     return deal.stage !== 'won' && deal.stage !== 'lost';
}

/**
 * @param deal - Deal.
 * @param now - Current time.
 * @returns Whether the deal's next step is due today or overdue.
 */
export function isLeadDue(deal: Pick<CrmDeal, 'stage' | 'next_step_at'>, now = new Date()): boolean {
     return isOpenDeal(deal) && !!deal.next_step_at && new Date(deal.next_step_at) <= endOfDay(now);
}

/**
 * @param deal - Deal.
 * @returns Whether nobody has tried to reach this new lead yet.
 */
export function isFreshLead(deal: Pick<CrmDeal, 'stage' | 'first_contact_at'>): boolean {
     return deal.stage === 'lead' && !deal.first_contact_at;
}

/**
 * Order of the queue: new leads without contact first (longest waiting on top), then by next step.
 *
 * @param a - Deal.
 * @param b - Deal.
 * @returns Comparator result.
 */
export function compareLeads(a: CrmDeal, b: CrmDeal): number {
     const fresh = Number(isFreshLead(b)) - Number(isFreshLead(a));
     if (fresh) return fresh;
     const key = (d: CrmDeal) => (isFreshLead(d) ? d.created_at : d.next_step_at) ?? '';
     return key(a).localeCompare(key(b));
}

/**
 * @param deals - All deals.
 * @param now - Current time.
 * @returns Leads to call back today, in queue order.
 */
export function getDueLeads(deals: CrmDeal[], now = new Date()): CrmDeal[] {
     return deals.filter((d) => isLeadDue(d, now)).sort(compareLeads);
}

/**
 * @param deal - Open deal.
 * @param now - Current time.
 * @returns Queue group of the deal.
 */
export function leadGroup(deal: CrmDeal, now = new Date()): LeadGroupId {
     if (!deal.next_step_at) return 'none';
     if (isLeadDue(deal, now)) return 'today';
     return calendarDaysBetween(now, new Date(deal.next_step_at)) <= 7 ? 'soon' : 'later';
}

/**
 * Groups open deals for the queue; empty groups are left out.
 *
 * @param deals - All deals.
 * @param now - Current time.
 * @returns Groups in display order.
 */
export function groupLeads(deals: CrmDeal[], now = new Date()): Array<{ id: LeadGroupId; title: string; deals: CrmDeal[] }> {
     const open = deals.filter(isOpenDeal).sort(compareLeads);
     return LEAD_GROUPS.map((g) => ({ ...g, deals: open.filter((d) => leadGroup(d, now) === g.id) })).filter((g) => g.deals.length > 0);
}

/**
 * Main contact of a deal: the one set on it, otherwise the first of its contacts.
 *
 * @param deal - Deal.
 * @returns Contact, or null.
 */
export function dealContact(deal: CrmDeal): CrmContact | null {
     return deal.contact ?? deal.contacts?.[0]?.contact ?? null;
}

/**
 * @param deal - Deal.
 * @returns Who to call: the person, otherwise the company, otherwise the deal's title.
 */
export function dealPerson(deal: CrmDeal): string {
     const c = dealContact(deal);
     return [c?.first_name, c?.last_name].filter(Boolean).join(' ').trim() || deal.company?.name || deal.title;
}

/** Ways to reach a lead; a missing value has no link. */
export interface LeadReach {
     phone: string | null;
     telHref: string | null;
     email: string | null;
     mailHref: string | null;
}

/**
 * Phone and e-mail of a lead with ready links; the company's data fill the gaps of the contact.
 *
 * @param deal - Deal.
 * @returns Values and `tel:` / `mailto:` links.
 */
export function leadReach(deal: CrmDeal): LeadReach {
     const contact = dealContact(deal);
     const phone = (contact?.phone || deal.company?.phone || '').trim() || null;
     const email = (contact?.email || deal.company?.email || '').trim() || null;
     const digits = phone?.replace(/[^\d+]/g, '') ?? '';
     const validEmail = email && /^[^\s@<>"]+@[^\s@<>"]+$/.test(email);
     return { phone, telHref: digits.length >= 7 ? `tel:${digits}` : null, email, mailHref: validEmail ? `mailto:${encodeURIComponent(email).replace('%40', '@')}` : null };
}

/**
 * Waiting time in words: minutes, hours, then days.
 *
 * @param since - ISO time.
 * @param now - Current time.
 * @returns For example "38 min", "3 h", "2 dni".
 */
export function formatWait(since: string, now = new Date()): string {
     const minutes = Math.max(0, Math.floor((now.getTime() - new Date(since).getTime()) / 60_000));
     if (minutes < 60) return `${Math.max(1, minutes)} min`;
     const hours = Math.floor(minutes / 60);
     if (hours < 24) return `${hours} h`;
     const days = Math.floor(hours / 24);
     return days === 1 ? '1 dzień' : `${days} dni`;
}

/**
 * Short time label of a lead row.
 *
 * @param deal - Deal.
 * @param now - Current time.
 * @returns Label and whether it needs a warning colour.
 */
export function leadTime(deal: CrmDeal, now = new Date()): { label: string; late: boolean } {
     if (!deal.next_step_at) return { label: 'brak', late: true };
     if (isFreshLead(deal) && deal.created_at && isLeadDue(deal, now)) {
          return { label: formatWait(deal.created_at, now), late: calendarDaysBetween(new Date(deal.created_at), now) > 0 };
     }
     const at = new Date(deal.next_step_at);
     return { label: formatRelativeDate(at, now), late: calendarDaysBetween(now, at) < 0 };
}

/**
 * Next step in one sentence, e.g. "Zapytać o decyzję, jutro".
 *
 * @param deal - Deal.
 * @param now - Current time.
 * @returns Sentence for the "Następny krok" box.
 */
export function describeNextStep(deal: CrmDeal, now = new Date()): string {
     if (!deal.next_step_at) return 'Brak. Ustal, co dalej.';
     const step = deal.next_step || 'Wrócić do klienta';
     if (isFreshLead(deal) && deal.created_at && isLeadDue(deal, now)) return `${step}, czeka ${formatWait(deal.created_at, now)}`;
     return `${step}, ${formatRelativeDate(deal.next_step_at, now)}`;
}

/**
 * @param base - Starting day.
 * @param days - Days to add.
 * @param hour - Hour of the result (local time).
 * @returns The new date.
 */
function dayAt(base: Date, days: number, hour: number): Date {
     return new Date(base.getFullYear(), base.getMonth(), base.getDate() + days, hour, 0, 0, 0);
}

/**
 * @param now - Current time.
 * @returns Days until the next Monday (1 to 7).
 */
function daysToMonday(now: Date): number {
     return ((8 - now.getDay()) % 7) || 7;
}

/**
 * Dates offered after a contact attempt.
 *
 * @param outcome - How the attempt ended.
 * @param now - Current time.
 * @returns Options for one-click planning; none when the deal gets closed.
 */
export function outcomeOptions(outcome: ContactOutcome, now = new Date()): NextStepOption[] {
     if (outcome === 'not_for_us') return [];
     if (outcome === 'talked') {
          return [
               { label: 'Jutro', at: dayAt(now, 1, 9) },
               { label: 'Za 3 dni', at: dayAt(now, 3, 9) },
               { label: 'Za tydzień', at: dayAt(now, 7, 9) },
               { label: 'Za miesiąc', at: dayAt(now, 30, 9) },
          ];
     }
     const later = now.getHours() < 15 ? [{ label: 'Dziś 16:00', at: dayAt(now, 0, 16) }] : [];
     return [...later, { label: 'Jutro 9:00', at: dayAt(now, 1, 9) }, { label: 'W poniedziałek', at: dayAt(now, daysToMonday(now), 9) }];
}

/**
 * Dates offered when moving a lead's next step.
 *
 * @param now - Current time.
 * @returns Options of the "Następny krok" box.
 */
export function moveOptions(now = new Date()): NextStepOption[] {
     return [
          { label: 'Jutro', at: dayAt(now, 1, 9) },
          { label: 'W poniedziałek', at: dayAt(now, daysToMonday(now), 9) },
          { label: 'Za tydzień', at: dayAt(now, 7, 9) },
          { label: 'Za miesiąc', at: dayAt(now, 30, 9) },
     ];
}

/**
 * Formats a deal value with its currency; a range when both ends are set.
 *
 * @param deal - Deal.
 * @returns For example "11 200 zł", or an empty string when no value is set.
 */
export function formatDealValue(deal: Pick<CrmDeal, 'value' | 'value_max' | 'currency'>): string {
     const unit = deal.currency === 'PLN' || !deal.currency ? 'zł' : deal.currency;
     const amount = (n: number) => new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 0, useGrouping: true }).format(n);
     const low = Number(deal.value) || 0;
     const high = Number(deal.value_max) || 0;
     if (!low && !high) return '';
     return low && high > low ? `${amount(low)}-${amount(high)} ${unit}` : `${amount(high || low)} ${unit}`;
}
