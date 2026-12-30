/**
 * The "Dziś" queue: everything that waits for the signed-in person, in one list.
 * Pure functions, so order, grouping and counts are unit-tested.
 *
 * @module lib/today-queue
 */
import type { CrmDeal } from '@/app/types/crmTypes';
import { getAssigneeIds, getAwaitingApproval, getColumnRole, type OverviewColumn, type OverviewTask } from './dashboard';
import { calendarDaysBetween, formatRelativeDate } from './format-date';
import { dealPerson, getDueLeads, leadTime } from './leads';

/** Days after which a waiting decision is marked as old. */
const OLD_AFTER_DAYS = 7;

/** Kind of a queue item. */
export type QueueKind = 'lead' | 'approval' | 'self';

/** Filter of the queue. */
export type QueueFilter = 'all' | QueueKind;

/** Task fields the queue needs. */
export interface QueueTask extends OverviewTask {
     due_date: string | null;
     estimate_hours?: number | null;
     snoozed_until?: string | null;
}

/** One row of the queue. */
export type QueueItem = {
     /** Unique in the queue: kind and record id. */
     id: string;
     title: string;
     subtitle: string;
     /** Short time label on the right. */
     time: string;
     /** Draws the time in the warning colour. */
     late: boolean;
} & ({ kind: 'lead'; deal: CrmDeal } | { kind: 'approval' | 'self'; task: QueueTask });

/** Titled part of the queue. */
export interface QueueGroup {
     id: string;
     kind: QueueKind;
     title: string;
     items: QueueItem[];
}

/** Input of {@link buildTodayQueue}. */
export interface QueueInput {
     /** Deals; empty for people without CRM access. */
     deals: CrmDeal[];
     columns: OverviewColumn[];
     tasks: QueueTask[];
     /** Board titles by id. */
     boardTitles: Record<string, string>;
     userId?: string | null;
     now?: Date;
}

/**
 * @param date - Day.
 * @returns The day as YYYY-MM-DD in local time.
 */
export function dayKey(date: Date): string {
     return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/**
 * @param task - Task.
 * @param now - Current time.
 * @returns Whether the task was put off to a later day.
 */
export function isSnoozed(task: Pick<QueueTask, 'snoozed_until'>, now = new Date()): boolean {
     return !!task.snoozed_until && task.snoozed_until > dayKey(now);
}

/**
 * @param task - Task waiting for a decision.
 * @param now - Current time.
 * @returns Queue row.
 */
function approvalItem(task: QueueTask, now: Date): QueueItem {
     const updated = task.updated_at ? new Date(task.updated_at) : null;
     const days = updated ? calendarDaysBetween(updated, now) : 0;
     return {
          id: `approval:${task.id}`,
          kind: 'approval',
          task,
          title: task.title || 'Bez tytułu',
          subtitle: task.key ?? '',
          time: !updated ? '' : days >= 2 ? `${days} dni` : formatRelativeDate(updated, now),
          late: days >= OLD_AFTER_DAYS,
     };
}

/**
 * @param task - Task the person does alone.
 * @param board - Board title.
 * @param now - Current time.
 * @returns Queue row.
 */
function selfItem(task: QueueTask, board: string, now: Date): QueueItem {
     const due = task.due_date ? new Date(`${task.due_date}T00:00`) : null;
     return { id: `self:${task.id}`, kind: 'self', task, title: task.title || 'Bez tytułu', subtitle: [task.key, board].filter(Boolean).join(', '), time: due ? formatRelativeDate(due, now) : '', late: !!due && calendarDaysBetween(now, due) < 0 };
}

/**
 * @param deal - Lead to call.
 * @param now - Current time.
 * @returns Queue row.
 */
export function leadItem(deal: CrmDeal, now = new Date()): QueueItem {
     const time = leadTime(deal, now);
     const person = dealPerson(deal);
     return { id: `lead:${deal.id}`, kind: 'lead', deal, title: person, subtitle: deal.title === person ? (deal.next_step ?? '') : deal.title, time: time.label, late: time.late };
}

/**
 * Builds the queue: leads to call, then decisions grouped by product (largest group first),
 * then the person's own tasks due today or overdue. Empty groups are left out.
 *
 * @param input - Records and the signed-in user.
 * @returns Groups in display order.
 */
export function buildTodayQueue({ deals, columns, tasks, boardTitles, userId, now = new Date() }: QueueInput): QueueGroup[] {
     const awake = tasks.filter((t) => !isSnoozed(t, now));
     const approvals = getAwaitingApproval(columns, awake, userId);
     const approvalIds = new Set(approvals.map((t) => t.id));
     const doneColumns = new Set(columns.filter((c) => getColumnRole(c.title) === 'done').map((c) => c.id));

     const byBoard = new Map<string, QueueTask[]>();
     for (const t of approvals) byBoard.set(t.board_id, [...(byBoard.get(t.board_id) ?? []), t]);
     const title = (id: string) => boardTitles[id] ?? 'Inne';
     const approvalGroups = [...byBoard]
          .sort(([a, x], [b, y]) => y.length - x.length || title(a).localeCompare(title(b), 'pl'))
          .map(([id, list]): QueueGroup => ({ id: `approval:${id}`, kind: 'approval', title: `Zaakceptuj, ${title(id)}`, items: list.map((t) => approvalItem(t, now)) }));

     const own = awake
          .filter((t) => !t.completed && !approvalIds.has(t.id) && !!userId && getAssigneeIds(t).includes(userId) && !(t.column_id && doneColumns.has(t.column_id)))
          .filter((t) => t.due_date && t.due_date <= dayKey(now))
          .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)));

     return [
          { id: 'lead', kind: 'lead' as const, title: 'Oddzwoń', items: getDueLeads(deals, now).map((d) => leadItem(d, now)) },
          ...approvalGroups,
          { id: 'self', kind: 'self' as const, title: 'Zrób sam', items: own.map((t) => selfItem(t, title(t.board_id), now)) },
     ].filter((g) => g.items.length > 0);
}

/**
 * @param groups - Queue.
 * @returns Number of items per filter.
 */
export function countQueue(groups: QueueGroup[]): Record<QueueFilter, number> {
     const count = (kind?: QueueKind) => groups.filter((g) => !kind || g.kind === kind).reduce((sum, g) => sum + g.items.length, 0);
     return { all: count(), lead: count('lead'), approval: count('approval'), self: count('self') };
}

/**
 * Item to select once `id` leaves the list: the one after it, otherwise the one before.
 *
 * @param items - Items in display order, still containing `id`.
 * @param id - Item that leaves.
 * @returns Id of the next item, or null when the list becomes empty.
 */
export function nextItemId(items: QueueItem[], id: string): string | null {
     const i = items.findIndex((x) => x.id === id);
     if (i < 0) return items[0]?.id ?? null;
     return items[i + 1]?.id ?? items[i - 1]?.id ?? null;
}

/**
 * Tasks agents are working on: open, in a "w toku" column, assigned to nobody and not waiting for a decision.
 *
 * @param columns - Columns of the user's boards.
 * @param tasks - Tasks of the user's boards.
 * @param waiting - Ids of tasks that wait for a decision.
 * @returns Tasks, most recently changed first.
 */
export function getAgentWork<T extends OverviewTask>(columns: OverviewColumn[], tasks: T[], waiting: ReadonlySet<string>): T[] {
     const active = new Set(columns.filter((c) => getColumnRole(c.title) === 'progress').map((c) => c.id));
     return tasks
          .filter((t) => !t.completed && !!t.column_id && active.has(t.column_id) && getAssigneeIds(t).length === 0 && !waiting.has(t.id))
          .sort((a, b) => String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')));
}
