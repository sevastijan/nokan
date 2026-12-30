/**
 * How a board is read: which cards wait for the signed-in person, how a column is split
 * and where a dragged card lands. Pure functions, unit-tested.
 *
 * @module lib/board-view
 */
import type { Column, Task } from '@/app/types/globalTypes';
import { getAssigneeIds, getAwaitingApproval, getColumnRole, type OverviewColumn, type OverviewTask } from './dashboard';
import { formatRelativeDate, getDueState } from './format-date';

/** Titled part of a column. */
export interface BoardPart {
     id: 'waiting' | 'mine' | 'others' | 'agents' | 'all';
     /** Null when the column has a single part that needs no name. */
     title: string | null;
     tasks: Task[];
}

/** Task of a board in the shape shared with the dashboard and the queue. */
export type BoardOverviewTask = OverviewTask & { due_date: string | null };

/**
 * @param task - Board task.
 * @returns The same task as the queue sees it.
 */
export function toOverviewTask(task: Task): BoardOverviewTask {
     return {
          id: task.id,
          key: task.key,
          title: task.title,
          board_id: task.board_id ?? '',
          column_id: task.column_id ?? null,
          completed: task.completed ?? false,
          updated_at: task.updated_at,
          user_id: task.user_id,
          collaborator_ids: (task.collaborators ?? []).map((c) => c.id),
          agent_autonomy: task.agent_autonomy,
          agent_output_url: task.agent_output_url,
          due_date: task.due_date ?? null,
     };
}

/**
 * @param columns - Board columns.
 * @param boardId - Board id.
 * @returns Columns in the shape shared with the dashboard.
 */
export function toOverviewColumns(columns: Column[], boardId: string): OverviewColumn[] {
     return columns.map((c, index) => ({ id: c.id, board_id: boardId, title: c.title ?? '', order: c.order ?? index }));
}

/**
 * Cards of the board that wait for the person's decision, by the same rule as the "Dziś" queue.
 *
 * @param columns - Board columns with tasks.
 * @param boardId - Board id.
 * @param userId - Signed-in person.
 * @returns Ids of the cards.
 */
export function getWaitingIds(columns: Column[], boardId: string, userId?: string | null): Set<string> {
     const tasks = columns.flatMap((c) => c.tasks.map((t) => ({ ...toOverviewTask(t), column_id: c.id, board_id: boardId })));
     return new Set(getAwaitingApproval(toOverviewColumns(columns, boardId), tasks, userId).map((t) => t.id));
}

/**
 * Splits a column: what waits for the person first, then their own cards, other people's and the agents'.
 * A finished column stays whole.
 *
 * @param column - Column with tasks in board order.
 * @param waiting - Cards waiting for a decision.
 * @param userId - Signed-in person.
 * @returns Parts with cards, in display order.
 */
export function splitColumn(column: Column, waiting: ReadonlySet<string>, userId?: string | null): BoardPart[] {
     const role = getColumnRole(column.title ?? '');
     if (role === 'done') return column.tasks.length ? [{ id: 'all', title: null, tasks: column.tasks }] : [];
     const groups: Record<'waiting' | 'mine' | 'others' | 'agents', Task[]> = { waiting: [], mine: [], others: [], agents: [] };
     for (const task of column.tasks) {
          const people = getAssigneeIds(toOverviewTask(task));
          if (waiting.has(task.id)) groups.waiting.push(task);
          else if (userId && people.includes(userId)) groups.mine.push(task);
          else if (people.length) groups.others.push(task);
          else groups.agents.push(task);
     }
     const titles = { waiting: 'Czeka na Ciebie', mine: 'Dla Ciebie', others: 'U innych osób', agents: role === 'progress' ? 'Agenci pracują' : 'Dla agentów' };
     const parts = (['waiting', 'mine', 'others', 'agents'] as const).filter((id) => groups[id].length > 0).map((id): BoardPart => ({ id, title: titles[id], tasks: groups[id] }));
     return parts;
}

/**
 * Puts a moved card into the full list of a column, next to the cards the user saw around the drop place.
 * The list on the screen may be filtered and split, so its indexes do not match the stored order.
 *
 * @param all - All cards of the column in stored order, without the moved one.
 * @param visible - Cards shown in the column in display order, without the moved one.
 * @param moved - Moved card.
 * @param index - Drop position among the visible cards.
 * @returns New stored order.
 */
export function insertTask(all: Task[], visible: Task[], moved: Task, index: number): Task[] {
     const before = visible[index];
     const after = visible[index - 1];
     const at = before ? all.findIndex((t) => t.id === before.id) : after ? all.findIndex((t) => t.id === after.id) + 1 : all.length;
     return [...all.slice(0, at), moved, ...all.slice(at)];
}

/**
 * @param hours - Estimate.
 * @returns Text such as `2,5 h`, or an empty string.
 */
export function formatHours(hours?: number | null): string {
     return hours ? `${String(hours).replace('.', ',')} h` : '';
}

/**
 * @param task - Card.
 * @param now - Current time.
 * @returns Date label and whether it has passed, or null without a date.
 */
export function taskDue(task: Pick<Task, 'end_date' | 'due_date' | 'completed'>, now = new Date()): { label: string; late: boolean } | null {
     const value = task.end_date || task.due_date;
     if (!value) return null;
     return { label: formatRelativeDate(value, now), late: !task.completed && getDueState(value, now) === 'overdue' };
}
