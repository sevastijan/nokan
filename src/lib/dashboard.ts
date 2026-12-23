/**
 * Pure helpers behind the dashboard ("Pulpit"): column roles, tasks awaiting approval,
 * project progress and recent activity. Kept free of I/O so they are unit-tested.
 */
import { calendarDaysBetween } from './format-date';

/** Role of a board column in the Nokan flow (Kolejka / W toku / Do akceptacji / Gotowe). */
export type ColumnRole = 'queue' | 'progress' | 'review' | 'done' | 'other';

/** Minimal column shape used by the dashboard. */
export interface OverviewColumn {
     id: string;
     board_id: string;
     title: string;
     order: number;
}

/** Minimal task shape used by the dashboard. */
export interface OverviewTask {
     id: string;
     /** Human-readable key such as `NG-12`. */
     key?: string | null;
     title: string | null;
     board_id: string;
     column_id: string | null;
     completed: boolean | null;
     updated_at?: string | null;
     /** Person set on the task itself (agents assign here; the app stores the author here). */
     user_id?: string | null;
     /** Ids of the people assigned in the task view. */
     collaborator_ids?: string[];
     agent_autonomy?: string | null;
     agent_output_url?: string | null;
}

/** Progress of one project (board). */
export interface ProjectProgress {
     total: number;
     done: number;
}

/**
 * Classifies a column by its name (Polish and English names).
 *
 * @param title - Column title.
 * @returns The column's role in the flow.
 */
export function getColumnRole(title: string): ColumnRole {
     const name = title.toLowerCase();
     if (/(gotowe|done|zrobione|complete|zakończ)/.test(name)) return 'done';
     if (/(akcept|review|weryfik|qa|test|validation)/.test(name)) return 'review';
     if (/(w toku|progress|w trakcie|doing)/.test(name)) return 'progress';
     if (/(kolejka|backlog|to do|todo|do zrobienia|queue|dziś|dzis|today|sprint)/.test(name)) return 'queue';
     return 'other';
}

/**
 * Finds the first column of a board with the given role, in board order.
 *
 * @param columns - All loaded columns.
 * @param boardId - Board to search.
 * @param role - Wanted role.
 * @returns The column, or undefined.
 */
export function findColumn(columns: OverviewColumn[], boardId: string, role: ColumnRole): OverviewColumn | undefined {
     return columns
          .filter((c) => c.board_id === boardId && getColumnRole(c.title) === role)
          .sort((a, b) => a.order - b.order)[0];
}

/**
 * People a task is assigned to. The people assigned in the task view decide, as they are what the
 * app shows as the assignment; a task without them falls back to the person set on the task itself.
 *
 * @param task - Task to read.
 * @returns User ids; empty when nobody is assigned.
 */
export function getAssigneeIds(task: Pick<OverviewTask, 'user_id' | 'collaborator_ids'>): string[] {
     if (task.collaborator_ids?.length) return task.collaborator_ids;
     return task.user_id ? [task.user_id] : [];
}

/**
 * Tasks waiting for the given person's decision: open tasks in a review column, or agent tasks
 * with `approval` autonomy that already have a result link. A task with assigned people
 * (see {@link getAssigneeIds}) is left out unless the user is one of them; unassigned tasks stay.
 * Without a known user every assigned task is left out, so nobody sees another person's tasks
 * while the session is still loading.
 *
 * @param columns - Columns of the user's boards.
 * @param tasks - Tasks of the user's boards.
 * @param userId - Id of the signed-in user, when already known.
 * @returns Tasks to approve, most recently updated first.
 */
export function getAwaitingApproval<T extends OverviewTask>(columns: OverviewColumn[], tasks: T[], userId?: string | null): T[] {
     const roles = new Map(columns.map((c) => [c.id, getColumnRole(c.title)]));
     return tasks
          .filter((t) => {
               if (t.completed) return false;
               const assignees = getAssigneeIds(t);
               if (assignees.length > 0 && !(userId && assignees.includes(userId))) return false;
               const role = t.column_id ? roles.get(t.column_id) : undefined;
               if (role === 'done') return false;
               return role === 'review' || (t.agent_autonomy === 'approval' && Boolean(t.agent_output_url));
          })
          .sort(byUpdatedDesc);
}

/**
 * Done/total task counts per board; a task counts as done when completed or in a done column.
 *
 * @param columns - Columns of the user's boards.
 * @param tasks - Tasks of the user's boards.
 * @returns Map of board id to progress.
 */
export function getProjectProgress(columns: OverviewColumn[], tasks: OverviewTask[]): Map<string, ProjectProgress> {
     const doneColumns = new Set(columns.filter((c) => getColumnRole(c.title) === 'done').map((c) => c.id));
     const progress = new Map<string, ProjectProgress>();
     for (const t of tasks) {
          const entry = progress.get(t.board_id) ?? { total: 0, done: 0 };
          entry.total += 1;
          if (t.completed || (t.column_id && doneColumns.has(t.column_id))) entry.done += 1;
          progress.set(t.board_id, entry);
     }
     return progress;
}

/**
 * Most recently changed tasks.
 *
 * @param tasks - Tasks of the user's boards.
 * @param limit - Maximum number of entries.
 * @returns Tasks sorted by `updated_at`, newest first.
 */
export function getRecentActivity<T extends OverviewTask>(tasks: T[], limit = 8): T[] {
     return tasks.filter((t) => t.updated_at).sort(byUpdatedDesc).slice(0, limit);
}

/** Minimal personal task shape for the "today" list and stats. */
export interface PersonalTask {
     completed: boolean;
     due_date?: string | null;
     updated_at?: string | null;
}

/**
 * Personal tasks for today: open tasks due today or overdue, then the nearest upcoming ones
 * when there are fewer than `min`.
 *
 * @param tasks - Tasks assigned to the user.
 * @param now - Reference time.
 * @param min - Minimum list length to fill with upcoming tasks.
 * @returns Tasks ordered by due date.
 */
export function getTodayTasks<T extends PersonalTask>(tasks: T[], now = new Date(), min = 5): T[] {
     const open = tasks.filter((t) => !t.completed);
     const dated = open.filter((t) => t.due_date).sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)));
     const due = dated.filter((t) => calendarDaysBetween(now, new Date(t.due_date!)) <= 0);
     if (due.length >= min) return due;
     const upcoming = dated.filter((t) => calendarDaysBetween(now, new Date(t.due_date!)) > 0);
     return [...due, ...upcoming].slice(0, Math.max(min, due.length));
}

/**
 * Counters for the dashboard stat tiles.
 *
 * @param tasks - Tasks assigned to the user.
 * @param now - Reference time.
 * @returns Open tasks due today, overdue tasks and tasks completed in the last 7 days.
 */
export function getPersonalStats(tasks: PersonalTask[], now = new Date()) {
     let dueToday = 0;
     let overdue = 0;
     let doneThisWeek = 0;
     for (const t of tasks) {
          if (t.completed) {
               if (t.updated_at && calendarDaysBetween(new Date(t.updated_at), now) <= 6) doneThisWeek += 1;
               continue;
          }
          if (!t.due_date) continue;
          const days = calendarDaysBetween(now, new Date(t.due_date));
          if (days === 0) dueToday += 1;
          else if (days < 0) overdue += 1;
     }
     return { dueToday, overdue, doneThisWeek };
}

function byUpdatedDesc(a: { updated_at?: string | null }, b: { updated_at?: string | null }): number {
     return String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? ''));
}
