/* eslint-disable @typescript-eslint/no-explicit-any -- row mappers take Prisma rows with varying includes */
import type { Attachment, Column, Task, TaskDetail, User } from '@/app/types/globalTypes';
import type { UserTask } from '@/app/store/endpoints/taskEndpoints';
import type { SlackChangeType } from '@/app/types/slackTypes';
import { procedure } from '../procedure';
import { USER_CARD, toUser, collaboratorsOf } from '../mappers';
import { badRequest, forbidden, notFound, RpcError } from '../errors';
import { randomUUID } from 'node:crypto';
import { serialize, dateOnly } from '@/server/db/serialize';
import { accessibleBoardIds, assertBoardAccess, assertSelf, assertTaskAccess, canSeeAllBoards } from '@/server/auth/access';
import type { DashboardOverview, DashboardTask } from '@/app/store/endpoints/dashboardEndpoints';
import { pickSnapshotFields, diffFields } from '@/app/lib/taskSnapshots';
import { recordTaskEdit } from '@/server/services/taskSnapshots';
import { notifySlackSafely } from '@/app/lib/slack/sendSlackNotification';
import type { Db } from '@/server/db/client';
import type { CurrentUser } from '@/server/auth/current-user';
import type { Prisma } from '@/generated/prisma/client';
import { formatTaskKey, parseTaskKey } from '@/lib/task-key';
import { completionForMove } from '@/server/tasks/completion';
import { rejectTask, type RejectTaskResult } from '@/server/tasks/rejection';
import { assertTaskReferences, changedReferences, referencesOffBoard } from '@/server/tasks/references';


/** Task columns the client may write. Anything else in a payload is ignored. */
const WRITABLE = [
     'title',
     'description',
     'board_id',
     'column_id',
     'priority',
     'user_id',
     'created_by',
     'sort_order',
     'completed',
     'start_date',
     'end_date',
     'due_date',
     'status_id',
     'is_recurring',
     'recurrence_type',
     'recurrence_interval',
     'recurrence_column_id',
     'next_occurrence_date',
     'type',
     'parent_id',
     'bug_url',
     'bug_scenario',
     'priority_id',
     'agent_track',
     'agent_autonomy',
     'agent_goal',
     'agent_context',
     'definition_of_done',
     'estimate_hours',
     'agent_output_url',
] as const;

const DATE_FIELDS = new Set(['start_date', 'end_date', 'due_date', 'next_occurrence_date']);

/**
 * Builds a Prisma data object from a client payload: known columns only,
 * `order` mapped to `sort_order`, dates parsed for `date` columns.
 *
 * @param payload - Fields from the client.
 * @returns Unchecked create/update data.
 */
function toTaskData(payload: Record<string, unknown>): Record<string, unknown> {
     const data: Record<string, unknown> = {};
     if (payload.order !== undefined && payload.sort_order === undefined) data.sort_order = payload.order;
     for (const key of WRITABLE) {
          if (!(key in payload) || payload[key] === undefined) continue;
          const value = payload[key];
          data[key] = DATE_FIELDS.has(key) ? dateOnly(value as string | null) : value;
     }
     return data;
}

type TaskRow = Prisma.tasksGetPayload<object>;

/** Include that loads the board key, so a returned task carries its `key`. */
const BOARD_KEY = { boards: { select: { key: true } } } as const;

/** Task row, optionally with its board key loaded through {@link BOARD_KEY}. */
type KeyedTaskRow = TaskRow & { boards?: { key: string } | null };

/**
 * Task in the list shape used by mutations (no relations).
 *
 * @param row - Task row.
 * @param extra - Fields to add or override.
 * @returns Task.
 */
function toTask(row: KeyedTaskRow, extra: Partial<Task> = {}): Task {
     const s = serialize<Record<string, any>>('tasks', { ...row, boards: undefined });
     return {
          id: s.id,
          key: formatTaskKey(row.boards?.key, row.number),
          title: s.title,
          description: s.description ?? '',
          column_id: s.column_id,
          board_id: s.board_id,
          priority: s.priority ?? '',
          user_id: s.user_id,
          order: s.sort_order ?? 0,
          sort_order: s.sort_order ?? 0,
          completed: s.completed,
          created_at: s.created_at,
          updated_at: s.updated_at,
          ...extra,
     } as Task;
}

/**
 * Fire-and-forget Slack notification for a task change (never fails the call).
 *
 * @param db - Prisma client.
 * @param payload - Board, task, change and author.
 */
function slack(db: Db, payload: { boardId: string; taskId: string; taskTitle: string | null; changeType: SlackChangeType; changedBy: string; details?: string }): void {
     void notifySlackSafely(db, { ...payload, taskTitle: payload.taskTitle || 'zadanie' });
}

/** Which changed field drives the Slack message after updateTask, and its change type. */
const SLACK_FIELD_MAP: Record<string, SlackChangeType> = {
     column_id: 'status',
     user_id: 'assigned',
     priority: 'priority',
     description: 'description',
     due_date: 'due_date',
     start_date: 'start_date',
     end_date: 'end_date',
     is_recurring: 'recurrence',
     recurrence_type: 'recurrence',
     type: 'type_changed',
     bug_url: 'bug_fields',
     bug_scenario: 'bug_fields',
};

const TYPE_LABELS: Record<string, string> = { task: 'Zadanie', story: 'Story', bug: 'Błąd' };

/**
 * Slack message text for the first meaningful changed field (same wording as before).
 *
 * @param field - Changed field.
 * @param t - Task after the update, serialized.
 * @returns Details text.
 */
function slackDetails(field: string, t: Record<string, any>): string | undefined {
     switch (field) {
          case 'column_id':
               return 'zmienił(a) status';
          case 'priority':
               return 'zmienił(a) priorytet';
          case 'user_id':
               return t.user_id ? 'przypisał(a) zadanie' : 'usunął/ęła przypisanie';
          case 'description':
               return 'zaktualizował(a) opis';
          case 'due_date':
               return t.due_date ? `ustawił(a) termin: ${t.due_date}` : 'usunął/ęła termin';
          case 'start_date':
               return t.start_date ? `ustawił(a) datę rozpoczęcia: ${t.start_date}` : 'usunął/ęła datę rozpoczęcia';
          case 'end_date':
               return t.end_date ? `ustawił(a) datę zakończenia: ${t.end_date}` : 'usunął/ęła datę zakończenia';
          case 'is_recurring':
          case 'recurrence_type':
               return t.is_recurring ? 'ustawił(a) cykliczność' : 'wyłączył(a) cykliczność';
          case 'type':
               return `zmienił(a) typ na ${TYPE_LABELS[t.type] || t.type}`;
          case 'bug_url':
               return 'zaktualizował(a) URL błędu';
          case 'bug_scenario':
               return 'zaktualizował(a) scenariusz błędu';
          default:
               return undefined;
     }
}

const USER_TASK_INCLUDE = {
     boards: { select: { title: true, key: true } },
     priority_ref: { select: { id: true, label: true, color: true } },
     task_collaborators: { select: { user_id: true, users: { select: USER_CARD } } },
} as const;

export const taskProcedures = {
     /**
      * Top-level tasks the user is assigned to. "Assigned" means the same as in the task view:
      * the user is among the task's collaborators. The legacy `tasks.user_id` column cannot be
      * edited from the UI, so it does not decide what shows up in "Your Tasks".
      */
     getUserTasks: procedure<string, UserTask[]>(async ({ db, user }, userId) => {
          assertSelf(user, userId);
          const collabRows = await db.task_collaborators.findMany({ where: { user_id: userId }, select: { task_id: true } });
          const assignedIds = [...new Set(collabRows.flatMap((r) => (r.task_id ? [r.task_id] : [])))];
          const assigned = assignedIds.length ? await db.tasks.findMany({ where: { id: { in: assignedIds }, parent_id: null }, include: USER_TASK_INCLUDE }) : [];

          const tasks: UserTask[] = assigned.map((t) => {
               const s = serialize<Record<string, any>>('tasks', { ...t, boards: undefined, priority_ref: undefined, task_collaborators: undefined });
               return {
                    id: t.id,
                    key: formatTaskKey(t.boards?.key, t.number),
                    title: t.title || '',
                    description: t.description || '',
                    column_id: t.column_id,
                    board_id: t.board_id,
                    board_title: t.boards?.title ?? '',
                    priority: t.priority || '',
                    priority_info: t.priority_ref ? { id: t.priority_ref.id, label: t.priority_ref.label, color: t.priority_ref.color } : null,
                    user_id: t.user_id ?? undefined,
                    completed: t.completed,
                    created_at: s.created_at,
                    updated_at: s.updated_at,
                    due_date: s.due_date || null,
                    type: (t.type as UserTask['type']) || 'task',
                    collaborators: collaboratorsOf(t.task_collaborators) as UserTask['collaborators'],
               };
          });
          // Soonest due date first (no date last), then most recently updated
          tasks.sort((a, b) => {
               if (a.due_date && b.due_date) return new Date(a.due_date).getTime() - new Date(b.due_date).getTime();
               if (a.due_date && !b.due_date) return -1;
               if (!a.due_date && b.due_date) return 1;
               return new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime();
          });
          return tasks;
     }),

     addTask: procedure<Partial<TaskDetail> & { column_id: string }, Task>(async ({ db, user }, payload) => {
          const column = await db.columns.findUnique({ where: { id: payload.column_id }, select: { board_id: true } });
          if (!column) throw notFound('Column not found');
          const boardId = column.board_id;
          if (!boardId) throw badRequest('Missing board_id');
          await assertBoardAccess(db, user, boardId);
          if (payload.board_id && payload.board_id !== boardId) throw badRequest('Column is not on the task board');
          await assertTaskReferences(db, boardId, payload as Record<string, unknown>);
          const data = { ...toTaskData(payload as Record<string, unknown>), board_id: boardId, column_id: payload.column_id, completed: false, sort_order: 0 };
          const row = await db.tasks.create({ data: data as Prisma.tasksUncheckedCreateInput, include: BOARD_KEY });
          const task = toTask(row, {
               user_id: row.user_id ?? undefined,
               images: undefined,
               assignee: undefined,
               ...pickDates(row),
               status_id: row.status_id,
          });
          slack(db, { boardId, taskId: row.id, taskTitle: row.title, changeType: 'task_created', changedBy: row.created_by || 'Ktoś', details: 'utworzył(a) zadanie' });
          return task;
     }),

     addStarterTask: procedure<{ templateTaskId: string; boardId: string; columnId: string; order: number }, Task>(async ({ db, user }, { templateTaskId, boardId, columnId, order }) => {
          await assertBoardAccess(db, user, boardId);
          await assertTaskReferences(db, boardId, { column_id: columnId });
          const tpl = await db.template_tasks.findUnique({ where: { id: templateTaskId } });
          if (!tpl) throw notFound('Template task not found');
          const row = await db.tasks.create({
               data: { title: tpl.title, description: tpl.description, board_id: boardId, column_id: columnId, sort_order: order, completed: false },
               include: BOARD_KEY,
          });
          return toTask(row, { assignee: undefined, ...pickDates(row), status_id: row.status_id });
     }),

     /** Resolves a task key such as `NG-12` to the task id and its board (board access required). */
     resolveTaskKey: procedure<{ key: string }, { taskId: string; boardId: string }>(async ({ db, user }, { key }) => {
          const parsed = parseTaskKey(key);
          if (!parsed) throw badRequest('Invalid task key');
          const task = await db.tasks.findFirst({ where: { number: parsed.number, boards: { key: parsed.boardKey } }, select: { id: true, board_id: true } });
          if (!task) throw notFound('Task not found');
          await assertBoardAccess(db, user, task.board_id);
          return { taskId: task.id, boardId: task.board_id };
     }),

     /** Task with creator, priority, attachments, comments (with authors) and collaborators. */
     getTaskById: procedure<{ taskId: string }, TaskDetail>(async ({ db, user }, { taskId }) => {
          await assertTaskAccess(db, user, taskId);
          const t = await db.tasks.findUnique({
               where: { id: taskId },
               include: {
                    task_attachments: true,
                    task_comments: { include: { users: { select: USER_CARD } } },
                    created_by_user: { select: { ...USER_CARD, role: true, created_at: true } },
                    priority_ref: { select: { id: true, label: true, color: true } },
                    task_collaborators: { select: { user_id: true, users: { select: USER_CARD } } },
                    ...BOARD_KEY,
               },
          });
          if (!t) throw notFound('Task not found');
          const s = serialize<Record<string, any>>('tasks', { ...t, boards: undefined, task_attachments: undefined, task_comments: undefined, created_by_user: undefined, priority_ref: undefined, task_collaborators: undefined });

          const creator: User | null = t.created_by_user
               ? ({
                      ...toUser(t.created_by_user),
                      name: t.created_by_user.name,
                      email: t.created_by_user.email,
                      role: (t.created_by_user.role ?? undefined) as User['role'],
                      created_at: t.created_by_user.created_at?.toISOString(),
                 } as User)
               : null;

          const attachments = serialize<Attachment[]>('task_attachments', t.task_attachments).map((a) => ({
               id: a.id,
               task_id: a.task_id,
               file_name: a.file_name,
               file_path: a.file_path,
               file_size: a.file_size,
               mime_type: a.mime_type,
               uploaded_by: a.uploaded_by,
               created_at: a.created_at,
          }));

          const comments = t.task_comments.map((c) => {
               const sc = serialize<Record<string, any>>('task_comments', { ...c, users: undefined });
               const author = c.users
                    ? { id: c.users.id, name: c.users.name, email: c.users.email, image: c.users.image || undefined, custom_name: c.users.custom_name, custom_image: c.users.custom_image }
                    : c.source === 'api' && c.author_email
                      ? { id: 'api', name: c.author_email, email: c.author_email, image: undefined }
                      : { id: '', name: 'Nieznany użytkownik', email: '', image: undefined };
               return { id: c.id, task_id: c.task_id, user_id: c.user_id, content: c.content, created_at: sc.created_at, updated_at: sc.updated_at, parent_id: c.parent_id || null, author };
          });

          const recurrence = s.recurrence_type;
          return {
               id: t.id,
               key: formatTaskKey(t.boards?.key, t.number),
               title: t.title,
               description: t.description,
               column_id: t.column_id,
               board_id: t.board_id,
               priority: t.priority ?? null,
               user_id: t.user_id ?? null,
               created_by: t.created_by ?? null,
               creator,
               order: t.sort_order ?? 0,
               completed: t.completed,
               created_at: s.created_at ?? null,
               updated_at: s.updated_at ?? null,
               images: null,
               collaborators: collaboratorsOf(t.task_collaborators),
               start_date: s.start_date ?? null,
               end_date: s.end_date ?? null,
               due_date: s.due_date ?? null,
               status_id: t.status_id ?? null,
               priority_info: t.priority_ref ? { id: t.priority_ref.id, label: t.priority_ref.label, color: t.priority_ref.color } : null,
               attachments,
               comments,
               imagePreview: null,
               hasUnsavedChanges: false,
               is_recurring: t.is_recurring ?? false,
               recurrence_type: ['daily', 'weekly', 'monthly', 'yearly'].includes(recurrence) ? recurrence : null,
               recurrence_interval: t.recurrence_interval ?? null,
               recurrence_column_id: t.recurrence_column_id ?? null,
               next_occurrence_date: s.next_occurrence_date ?? null,
               type: (t.type ?? 'task') as TaskDetail['type'],
               parent_id: t.parent_id ?? null,
               bug_url: t.bug_url ?? null,
               bug_scenario: t.bug_scenario ?? null,
               agent_track: t.agent_track ?? null,
               agent_autonomy: t.agent_autonomy ?? null,
               agent_goal: t.agent_goal ?? null,
               agent_context: t.agent_context ?? null,
               definition_of_done: t.definition_of_done ?? null,
               estimate_hours: t.estimate_hours != null ? Number(t.estimate_hours) : null,
               agent_output_url: t.agent_output_url ?? null,
          } as unknown as TaskDetail;
     }),

     /**
      * Dashboard overview: columns and top-level tasks of the given boards,
      * limited to the boards the caller can open.
      */
     getDashboardOverview: procedure<string[], DashboardOverview>(async ({ db, user }, boardIds) => {
          const requested = Array.isArray(boardIds) ? boardIds.filter((id): id is string => typeof id === 'string') : [];
          if (!requested.length) return { columns: [], tasks: [] };
          const allowed = canSeeAllBoards(user) ? null : await accessibleBoardIds(db, user.id);
          const ids = allowed ? requested.filter((id) => allowed.has(id)) : requested;
          if (!ids.length) return { columns: [], tasks: [] };
          const [columns, tasks] = await Promise.all([
               db.columns.findMany({ where: { board_id: { in: ids } }, select: { id: true, board_id: true, title: true, order: true } }),
               db.tasks.findMany({
                    where: { board_id: { in: ids }, parent_id: null },
                    select: { id: true, number: true, title: true, board_id: true, column_id: true, completed: true, updated_at: true, due_date: true, priority: true, user_id: true, agent_autonomy: true, agent_output_url: true, ...BOARD_KEY },
               }),
          ]);
          return {
               columns: columns.map((c) => ({ id: c.id, board_id: c.board_id ?? '', title: c.title ?? '', order: c.order ?? 0 })),
               tasks: tasks.map(
                    (t): DashboardTask => ({
                         id: t.id,
                         key: formatTaskKey(t.boards?.key, t.number),
                         title: t.title,
                         board_id: t.board_id,
                         column_id: t.column_id,
                         completed: t.completed,
                         updated_at: t.updated_at?.toISOString() ?? null,
                         due_date: t.due_date ? t.due_date.toISOString().slice(0, 10) : null,
                         priority: t.priority ?? null,
                         user_id: t.user_id ?? null,
                         agent_autonomy: t.agent_autonomy ?? null,
                         agent_output_url: t.agent_output_url ?? null,
                    }),
               ),
          };
     }),

     /** Board tasks having a start, end or due date, with assignee (calendar). */
     getTasksWithDates: procedure<string, Task[]>(async ({ db, user }, boardId) => {
          await assertBoardAccess(db, user, boardId);
          const rows = await db.tasks.findMany({
               where: { board_id: boardId, OR: [{ start_date: { not: null } }, { end_date: { not: null } }, { due_date: { not: null } }] },
               include: { user: { select: USER_CARD } },
          });
          return rows.map((t) => {
               const s = serialize<Record<string, any>>('tasks', { ...t, user: undefined });
               return {
                    id: t.id,
                    title: t.title,
                    description: t.description ?? '',
                    column_id: t.column_id,
                    board_id: t.board_id,
                    priority: t.priority ?? '',
                    user_id: t.user_id ?? undefined,
                    order: t.sort_order ?? 0,
                    sort_order: t.sort_order ?? 0,
                    completed: t.completed,
                    created_at: undefined,
                    updated_at: undefined,
                    assignee: t.user ? { ...toUser(t.user), name: t.user.name, email: t.user.email, image: t.user.image, custom_name: t.user.custom_name, custom_image: t.user.custom_image } : undefined,
                    start_date: s.start_date,
                    end_date: s.end_date,
                    due_date: s.due_date,
                    status_id: t.status_id,
               } as Task;
          });
     }),

     removeTask: procedure<{ taskId: string; columnId: string }, { id: string; columnId: string }>(async ({ db, user }, { taskId, columnId }) => {
          await assertTaskAccess(db, user, taskId);
          await db.tasks.delete({ where: { id: taskId } });
          return { id: taskId, columnId };
     }),

     /** Updates a task, records a history snapshot of changed fields and notifies Slack. */
     updateTask: procedure<{ taskId: string; data: Partial<TaskDetail>; userId?: string }, Task>(async ({ db, user }, { taskId, data }) => {
          const boardId = await assertTaskAccess(db, user, taskId);
          const before = await db.tasks.findUnique({ where: { id: taskId } });
          if (!before) throw notFound('Task not found');
          // Moving a task to another board needs access to that board too, and a column on it
          const targetBoard = data.board_id && data.board_id !== boardId ? data.board_id : boardId;
          const changed = changedReferences(data as Record<string, unknown>, before);
          const taskData = toTaskData(data as Record<string, unknown>) as Prisma.tasksUncheckedUpdateInput;
          if (targetBoard !== boardId) {
               await assertBoardAccess(db, user, targetBoard);
               if (!data.column_id) throw badRequest('Moving a task to another board needs a column on it');
               await assertTaskReferences(db, targetBoard, { ...changed, column_id: data.column_id });
               // What the task keeps from the old board (status, parent, recurrence column) does not move with it
               const kept = { status_id: before.status_id, parent_id: before.parent_id, recurrence_column_id: before.recurrence_column_id, ...changed };
               for (const key of await referencesOffBoard(db, targetBoard, kept)) {
                    if (key !== 'column_id') taskData[key] = null;
               }
          } else {
               await assertTaskReferences(db, boardId, changed);
          }
          // A column change carries the completed flag with it, unless this save toggles the flag itself
          const togglesCompleted = data.completed !== undefined && data.completed !== before.completed;
          if (before.column_id && data.column_id && !togglesCompleted) {
               const completed = await completionForMove(db, before, before.column_id, data.column_id);
               if (completed !== undefined) taskData.completed = completed;
          }
          const updatedRow = await db.tasks.update({ where: { id: taskId }, data: taskData, include: BOARD_KEY });
          const updated = serialize<Record<string, any>>('tasks', { ...updatedRow, boards: undefined });

          if (before) {
               const beforeSnapshot = pickSnapshotFields(serialize('tasks', before));
               const changedFields = diffFields(beforeSnapshot, pickSnapshotFields(updated));
               if (changedFields.length > 0) {
                    // Autosaves of one typing session share a history entry and a Slack message
                    const announced = await recordTaskEdit(db, { taskId, changedBy: user.id, snapshot: beforeSnapshot, changedFields, lastActivityAt: before.updated_at });
                    const relevant = announced.find((f) => SLACK_FIELD_MAP[f]);
                    if (relevant) {
                         slack(db, { boardId: updated.board_id, taskId, taskTitle: updated.title, changeType: SLACK_FIELD_MAP[relevant], changedBy: user.id, details: slackDetails(relevant, updated) });
                    }
               }
          }

          return {
               ...toTask(updatedRow),
               user_id: updated.user_id ?? null,
               assignee: undefined,
               start_date: updated.start_date ?? null,
               end_date: updated.end_date ?? null,
               due_date: updated.due_date ?? null,
               status_id: updated.status_id ?? null,
               is_recurring: updated.is_recurring ?? false,
               recurrence_type: updated.recurrence_type ?? null,
               recurrence_interval: updated.recurrence_interval ?? null,
               recurrence_column_id: updated.recurrence_column_id ?? null,
               next_occurrence_date: updated.next_occurrence_date ?? null,
          } as Task;
     }),

     /**
      * Saves a drag and drop: new order (and column) of the given tasks on one board,
      * optionally setting the moved task's status.
      */
     reorderTasks: procedure<{ boardId: string; tasks: { id: string; sort_order: number; column_id?: string }[]; statusChange?: { taskId: string; statusId: string } }, null>(
          async ({ db, user }, { boardId, tasks, statusChange }) => {
               await assertBoardAccess(db, user, boardId);
               const columnIds = [...new Set(tasks.flatMap((t) => (t.column_id ? [t.column_id] : [])))];
               if (columnIds.length) {
                    const ok = await db.columns.count({ where: { id: { in: columnIds }, board_id: boardId } });
                    if (ok !== columnIds.length) throw badRequest('Column belongs to another board');
               }
               if (statusChange) await assertTaskReferences(db, boardId, { status_id: statusChange.statusId });
               // Tasks that change column take the completed flag of where they land
               const movedIds = tasks.flatMap((t) => (t.column_id ? [t.id] : []));
               const current = movedIds.length ? await db.tasks.findMany({ where: { id: { in: movedIds }, board_id: boardId }, select: { id: true, column_id: true, type: true, completed: true } }) : [];
               const completion = new Map<string, boolean>();
               for (const row of current) {
                    const target = tasks.find((t) => t.id === row.id)?.column_id;
                    if (!row.column_id || !target) continue;
                    const completed = await completionForMove(db, row, row.column_id, target);
                    if (completed !== undefined) completion.set(row.id, completed);
               }
               await db.$transaction([
                    ...tasks.map((t) =>
                         db.tasks.updateMany({
                              where: { id: t.id, board_id: boardId },
                              data: { sort_order: t.sort_order, ...(t.column_id ? { column_id: t.column_id } : {}), ...(completion.has(t.id) ? { completed: completion.get(t.id) } : {}) },
                         }),
                    ),
                    ...(statusChange ? [db.tasks.updateMany({ where: { id: statusChange.taskId, board_id: boardId }, data: { status_id: statusChange.statusId } })] : []),
               ]);
               return null;
          },
     ),

     /**
      * Rejects a task waiting for approval: back to `columnId` (when given), reopened,
      * result link withdrawn, reason kept as a rejection comment the agent can find.
      */
     rejectTask: procedure<{ taskId: string; columnId?: string | null; reason?: string | null }, RejectTaskResult>(async ({ db, user }, { taskId, columnId, reason }) => {
          await assertTaskAccess(db, user, taskId);
          try {
               return await rejectTask(db, { taskId, userId: user.id, columnId, reason });
          } catch (e) {
               if (e instanceof RangeError) throw badRequest(e.message);
               throw e;
          }
     }),
     updateTaskCompletion: procedure<{ taskId: string; completed: boolean }, { success: boolean }>(async ({ db, user }, { taskId, completed }) => {
          await assertTaskAccess(db, user, taskId);
          await db.tasks.update({ where: { id: taskId }, data: { completed } });
          return { success: true };
     }),

     updateTaskDates: procedure<{ taskId: string; start_date: string | null; end_date: string | null }, null>(async ({ db, user }, { taskId, start_date, end_date }) => {
          await assertTaskAccess(db, user, taskId);
          await db.tasks.update({ where: { id: taskId }, data: { start_date: dateOnly(start_date), end_date: dateOnly(end_date) } });
          return null;
     }),

     getPriorities: procedure<void, { id: string; label: string; color: string }[]>(async ({ db }) => {
          return db.priorities.findMany({ select: { id: true, label: true, color: true }, orderBy: [{ order_index: 'asc' }, { created_at: 'asc' }] });
     }),

     /** Adds a workspace priority. */
     addPriority: procedure<{ label: string; color: string }, { id: string; label: string; color: string }>(async ({ db }, { label, color }) => {
          return db.priorities.create({ data: { id: randomUUID(), label, color }, select: { id: true, label: true, color: true } });
     }),

     updatePriority: procedure<{ id: string; label: string; color: string }, { id: string; label: string; color: string }>(async ({ db }, { id, label, color }) => {
          return db.priorities.update({ where: { id }, data: { label, color, updated_at: new Date() }, select: { id: true, label: true, color: true } });
     }),

     /** Deletes a priority; built-in (system) priorities stay. */
     deletePriority: procedure<{ id: string }, null>(async ({ db }, { id }) => {
          const p = await db.priorities.findUnique({ where: { id }, select: { is_system: true } });
          if (!p) throw notFound('Priority not found');
          if (p.is_system) throw forbidden('System priorities cannot be deleted');
          await db.priorities.delete({ where: { id } });
          return null;
     }),

     /** Subtasks (type task) of a story, in order, with collaborators. */
     getSubtasks: procedure<{ storyId: string }, Task[]>(async ({ db, user }, { storyId }) => {
          await assertTaskAccess(db, user, storyId);
          const rows = await db.tasks.findMany({
               where: { parent_id: storyId, type: 'task' },
               orderBy: { sort_order: 'asc' },
               include: { ...BOARD_KEY, task_collaborators: { select: { user_id: true, users: { select: USER_CARD } } } },
          });
          return rows.map((t) =>
               toTask({ ...t, task_collaborators: undefined } as unknown as TaskRow, {
                    type: t.type as Task['type'],
                    parent_id: t.parent_id,
                    collaborators: collaboratorsOf(t.task_collaborators),
               }),
          );
     }),

     addSubtask: procedure<{ storyId: string; title: string; boardId: string; columnId: string; userId?: string }, Task>(async ({ db, user }, { storyId, title, boardId, columnId }) => {
          const storyBoard = await assertTaskAccess(db, user, storyId);
          if (storyBoard !== boardId) throw badRequest('Story belongs to another board');
          await assertTaskReferences(db, boardId, { column_id: columnId });
          const last = await db.tasks.findFirst({ where: { parent_id: storyId }, orderBy: { sort_order: 'desc' }, select: { sort_order: true } });
          const row = await db.tasks.create({
               data: { title, description: '', board_id: boardId, column_id: columnId, parent_id: storyId, type: 'task', completed: false, sort_order: (last?.sort_order ?? -1) + 1 },
               include: BOARD_KEY,
          });
          const parent = await db.tasks.findUnique({ where: { id: storyId }, select: { title: true } });
          slack(db, { boardId, taskId: storyId, taskTitle: parent?.title ?? null, changeType: 'subtask', changedBy: user.id, details: `dodano subtask: ${row.title}` });
          return toTask(row, { type: row.type as Task['type'], parent_id: row.parent_id });
     }),

     updateSubtaskCompletion: procedure<{ subtaskId: string; completed: boolean; storyId: string; userId?: string }, null>(async ({ db, user }, { subtaskId, completed, storyId }) => {
          await assertSubtaskOf(db, user, subtaskId, storyId);
          const sub = await db.tasks.update({ where: { id: subtaskId }, data: { completed }, select: { title: true } });
          const parent = await db.tasks.findUnique({ where: { id: storyId }, select: { board_id: true, title: true } });
          if (parent) {
               const label = sub.title || subtaskId;
               slack(db, { boardId: parent.board_id, taskId: storyId, taskTitle: parent.title, changeType: 'subtask', changedBy: user.id, details: completed ? `ukończono subtask: ${label}` : `przywrócono subtask: ${label}` });
          }
          return null;
     }),

     removeSubtask: procedure<{ subtaskId: string; storyId: string; userId?: string }, null>(async ({ db, user }, { subtaskId, storyId }) => {
          await assertSubtaskOf(db, user, subtaskId, storyId);
          const sub = await db.tasks.findUnique({ where: { id: subtaskId }, select: { title: true } });
          const parent = await db.tasks.findUnique({ where: { id: storyId }, select: { board_id: true, title: true } });
          await db.tasks.delete({ where: { id: subtaskId } });
          if (parent) {
               slack(db, { boardId: parent.board_id, taskId: storyId, taskTitle: parent.title, changeType: 'subtask', changedBy: user.id, details: `usunięto subtask: ${sub?.title || subtaskId}` });
          }
          return null;
     }),

     reorderSubtasks: procedure<{ storyId: string; subtaskIds: string[] }, null>(async ({ db, user }, { storyId, subtaskIds }) => {
          await assertTaskAccess(db, user, storyId);
          await db.$transaction(subtaskIds.map((id, index) => db.tasks.updateMany({ where: { id, parent_id: storyId }, data: { sort_order: index } })));
          return null;
     }),

     /** Changes task type; a story with subtasks cannot become a task, a story drops parent and recurrence. */
     updateTaskType: procedure<{ taskId: string; type: 'task' | 'story' | 'bug'; userId?: string }, Task>(async ({ db, user }, { taskId, type }) => {
          await assertTaskAccess(db, user, taskId);
          if (type === 'task') {
               const sub = await db.tasks.findFirst({ where: { parent_id: taskId }, select: { id: true } });
               if (sub) throw new RpcError(409, 'Cannot convert Story to Task: has subtasks');
          }
          const data: Prisma.tasksUncheckedUpdateInput = { type };
          if (type === 'story') Object.assign(data, { parent_id: null, is_recurring: false, recurrence_type: null, recurrence_interval: null, recurrence_column_id: null, next_occurrence_date: null });
          const row = await db.tasks.update({ where: { id: taskId }, data, include: BOARD_KEY });
          slack(db, { boardId: row.board_id, taskId, taskTitle: row.title, changeType: 'type_changed', changedBy: user.id, details: `zmieniono typ na ${TYPE_LABELS[type] || type}` });
          return toTask(row, { type: row.type as Task['type'], parent_id: row.parent_id });
     }),
};

/**
 * Throws unless the caller can open the subtask and `storyId` is its parent.
 * The story receives the Slack message of the change, so it must not be an
 * id picked by the client.
 *
 * @param db - Prisma client.
 * @param user - Caller.
 * @param subtaskId - The subtask.
 * @param storyId - The story the client names as its parent.
 */
async function assertSubtaskOf(db: Db, user: CurrentUser, subtaskId: string, storyId: string): Promise<void> {
     await assertTaskAccess(db, user, subtaskId);
     const sub = await db.tasks.findUnique({ where: { id: subtaskId }, select: { parent_id: true } });
     if (!sub?.parent_id || sub.parent_id !== storyId) throw badRequest('Subtask belongs to another story');
}

/**
 * Serialized date fields of a task row.
 *
 * @param row - Task row.
 * @returns start_date, end_date and due_date as "YYYY-MM-DD" or null.
 */
function pickDates(row: TaskRow): Pick<Task, 'start_date' | 'end_date' | 'due_date'> {
     const s = serialize<Record<string, any>>('tasks', row);
     return { start_date: s.start_date, end_date: s.end_date, due_date: s.due_date };
}

export const columnProcedures = {
     addColumn: procedure<{ board_id: string; title: string; order: number }, Column>(async ({ db, user }, { board_id, title, order }) => {
          await assertBoardAccess(db, user, board_id);
          const c = await db.columns.create({ data: { board_id, title, order } });
          return { id: c.id, boardId: c.board_id, title: c.title, order: c.order, tasks: [] } as Column;
     }),

     /** Deletes a column and its tasks. */
     removeColumn: procedure<{ columnId: string }, { id: string }>(async ({ db, user }, { columnId }) => {
          const col = await db.columns.findUnique({ where: { id: columnId }, select: { board_id: true } });
          if (!col?.board_id) throw notFound('Column not found');
          await assertBoardAccess(db, user, col.board_id);
          await db.$transaction([db.tasks.deleteMany({ where: { column_id: columnId } }), db.columns.delete({ where: { id: columnId } })]);
          return { id: columnId };
     }),

     updateColumnOrder: procedure<{ columnId: string; order: number }, { id: string; order: number }>(async ({ db, user }, { columnId, order }) => {
          const col = await db.columns.findUnique({ where: { id: columnId }, select: { board_id: true } });
          if (!col?.board_id) throw notFound('Column not found');
          await assertBoardAccess(db, user, col.board_id);
          const updated = await db.columns.update({ where: { id: columnId }, data: { order }, select: { id: true, order: true } });
          return { id: updated.id, order: updated.order ?? order };
     }),

     /** Saves the order of a board's columns (index in the list = order). */
     reorderColumns: procedure<{ boardId: string; columnIds: string[] }, null>(async ({ db, user }, { boardId, columnIds }) => {
          await assertBoardAccess(db, user, boardId);
          await db.$transaction(columnIds.map((id, order) => db.columns.updateMany({ where: { id, board_id: boardId }, data: { order } })));
          return null;
     }),

     updateColumnTitle: procedure<{ columnId: string; title: string }, { id: string; title: string }>(async ({ db, user }, { columnId, title }) => {
          const col = await db.columns.findUnique({ where: { id: columnId }, select: { board_id: true } });
          if (!col?.board_id) throw notFound('Column not found');
          await assertBoardAccess(db, user, col.board_id);
          await db.columns.update({ where: { id: columnId }, data: { title } });
          return { id: columnId, title };
     }),
};
