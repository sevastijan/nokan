/**
 * What the calendar shows on each day: tasks by date and next steps of leads by hour.
 * Pure functions, so ranges and layout are unit-tested.
 *
 * @module lib/calendar-view
 */
import { addDays, addMonths, differenceInCalendarDays, endOfMonth, endOfWeek, format, parseISO, startOfMonth, startOfWeek } from 'date-fns';
import { pl } from 'date-fns/locale';
import type { CalendarTask } from '@/app/store/slices/calendarApiSlice';
import type { CrmDeal } from '@/app/types/crmTypes';
import { dealPerson, isOpenDeal } from './leads';
import { dayKey } from './today-queue';

/** Views of the calendar. */
export type CalendarView = 'week' | 'month';

/** Tasks planned for more days than this appear only on their last day. */
const LONG_TASK_DAYS = 7;

/** Length of a lead's next step on the hour grid; the CRM stores only its start. */
const STEP_HOURS = 0.5;

/** Default hours of the week grid. */
const DAY_START = 8;
const DAY_END = 18;

/** One thing on a calendar day. */
export type CalendarItem =
     | { id: string; kind: 'task'; day: string; title: string; done: boolean; task: CalendarTask }
     | { id: string; kind: 'lead'; day: string; title: string; done: false; at: Date; deal: CrmDeal };

/** A lead's next step placed on the hour grid. */
export interface PlacedStep {
     item: Extract<CalendarItem, { kind: 'lead' }>;
     /** Start in hours, e.g. 9.5. */
     start: number;
     /** Column among overlapping steps. */
     lane: number;
     /** Number of columns the overlapping steps share. */
     lanes: number;
}

/**
 * @param view - Week or month.
 * @param date - Any day inside the period.
 * @returns All days on the screen; a month is filled up to whole weeks.
 */
export function visibleDays(view: CalendarView, date: Date): Date[] {
     const first = startOfWeek(view === 'week' ? date : startOfMonth(date), { weekStartsOn: 1 });
     const last = endOfWeek(view === 'week' ? date : endOfMonth(date), { weekStartsOn: 1 });
     return Array.from({ length: differenceInCalendarDays(last, first) + 1 }, (_, i) => addDays(first, i));
}

/**
 * @param view - Week or month.
 * @param date - Day in the current period.
 * @param step - 1 for the next period, -1 for the previous one.
 * @returns Day in the other period.
 */
export function movePeriod(view: CalendarView, date: Date, step: 1 | -1): Date {
     return view === 'week' ? addDays(date, 7 * step) : addMonths(date, step);
}

/**
 * @param view - Week or month.
 * @param date - Day in the period.
 * @returns For example "28 grudnia do 3 stycznia" or "Grudzień 2026".
 */
export function periodTitle(view: CalendarView, date: Date): string {
     if (view === 'month') {
          const label = format(date, 'LLLL yyyy', { locale: pl });
          return label[0].toUpperCase() + label.slice(1);
     }
     const days = visibleDays('week', date);
     const [first, last] = [days[0], days[6]];
     const sameMonth = first.getMonth() === last.getMonth();
     return sameMonth ? `${first.getDate()} do ${format(last, 'd MMMM', { locale: pl })}` : `${format(first, 'd MMMM', { locale: pl })} do ${format(last, 'd MMMM', { locale: pl })}`;
}

/**
 * Days a task belongs to: its range when both ends are set, otherwise its deadline or start.
 *
 * @param task - Task.
 * @returns Day keys (yyyy-mm-dd).
 */
export function taskDays(task: Pick<CalendarTask, 'start_date' | 'end_date' | 'due_date'>): string[] {
     const start = task.start_date?.slice(0, 10);
     const end = task.end_date?.slice(0, 10);
     if (start && end && end > start) {
          const length = differenceInCalendarDays(parseISO(end), parseISO(start)) + 1;
          return length > LONG_TASK_DAYS ? [end] : Array.from({ length }, (_, i) => dayKey(addDays(parseISO(start), i)));
     }
     const day = end ?? task.due_date?.slice(0, 10) ?? start;
     return day ? [day] : [];
}

/**
 * Collects what happens on each day. Leads go first, by hour; finished tasks go last.
 *
 * @param tasks - Tasks with dates.
 * @param deals - Leads; closed ones and those without a next step are skipped.
 * @returns Items by day key.
 */
export function itemsByDay(tasks: CalendarTask[], deals: CrmDeal[]): Map<string, CalendarItem[]> {
     const map = new Map<string, CalendarItem[]>();
     const add = (item: CalendarItem) => map.set(item.day, [...(map.get(item.day) ?? []), item]);
     deals
          .filter((deal) => isOpenDeal(deal) && deal.next_step_at)
          .map((deal) => ({ deal, at: new Date(deal.next_step_at!) }))
          .sort((a, b) => a.at.getTime() - b.at.getTime())
          .forEach(({ deal, at }) => add({ id: `lead:${deal.id}`, kind: 'lead', day: dayKey(at), title: dealPerson(deal), done: false, at, deal }));
     tasks
          .filter((task) => task.type !== 'story')
          .sort((a, b) => Number(!!a.completed) - Number(!!b.completed) || (a.title ?? '').localeCompare(b.title ?? '', 'pl'))
          .forEach((task) => taskDays(task).forEach((day) => add({ id: `task:${task.id}`, kind: 'task', day, title: task.title || 'Bez tytułu', done: !!task.completed, task })));
     return map;
}

/**
 * Puts steps of one day side by side when they overlap.
 *
 * @param items - Items of one day.
 * @returns Steps with their place on the grid.
 */
export function placeSteps(items: CalendarItem[]): PlacedStep[] {
     const steps = items.filter((item): item is PlacedStep['item'] => item.kind === 'lead').map((item) => ({ item, start: item.at.getHours() + item.at.getMinutes() / 60 }));
     const placed: PlacedStep[] = [];
     let cluster: PlacedStep[] = [];
     let clusterEnd = -1;
     const close = () => {
          const lanes = Math.max(0, ...cluster.map((s) => s.lane)) + 1;
          cluster.forEach((s) => (s.lanes = lanes));
          cluster = [];
     };
     for (const step of steps.sort((a, b) => a.start - b.start)) {
          if (step.start >= clusterEnd) close();
          const busy = new Set(cluster.filter((s) => s.start + STEP_HOURS > step.start).map((s) => s.lane));
          let lane = 0;
          while (busy.has(lane)) lane += 1;
          const next: PlacedStep = { ...step, lane, lanes: 1 };
          cluster.push(next);
          placed.push(next);
          clusterEnd = Math.max(clusterEnd, step.start + STEP_HOURS);
     }
     close();
     return placed;
}

/**
 * Hours the week grid must show: working hours, stretched when something is earlier or later.
 *
 * @param steps - All steps of the week.
 * @returns First hour and the hour the grid ends at.
 */
export function gridHours(steps: PlacedStep[]): { from: number; to: number } {
     return {
          from: Math.min(DAY_START, ...steps.map((s) => Math.floor(s.start))),
          to: Math.max(DAY_END, ...steps.map((s) => Math.ceil(s.start + STEP_HOURS))),
     };
}

/**
 * Moves a task to another day; a range keeps its length.
 *
 * @param task - Task.
 * @param day - New last day (yyyy-mm-dd).
 * @returns Only the date fields the task already uses.
 */
export function moveTaskDates(task: Pick<CalendarTask, 'start_date' | 'end_date' | 'due_date'>, day: string): Partial<Record<'start_date' | 'end_date' | 'due_date', string>> {
     const anchor = task.end_date ?? task.due_date ?? task.start_date;
     if (!anchor) return { due_date: day };
     const shift = differenceInCalendarDays(parseISO(day), parseISO(anchor.slice(0, 10)));
     const moved = (value?: string | null) => (value ? dayKey(addDays(parseISO(value.slice(0, 10)), shift)) : undefined);
     return Object.fromEntries(Object.entries({ start_date: moved(task.start_date), end_date: moved(task.end_date), due_date: moved(task.due_date) }).filter(([, value]) => value));
}
