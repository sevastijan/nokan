/**
 * Data access for the MCP tools, scoped to the boards the signed-in user can
 * reach (boards they own, plus boards they are a member of through the
 * board's own team, teams.board_id). Every read
 * and write checks that scope; the database client has full access, so this
 * class is the access boundary.
 *
 * @module lib/mcp/repository
 */

import type { Db } from '@/server/db/client';
import type { Prisma } from '@/generated/prisma/client';
import { McpToolError } from './errors';
import { completionForMove } from '@/server/tasks/completion';
import { REJECTION_SOURCE } from '@/server/tasks/rejection';
import { formatTaskKey, parseTaskKey } from '@/lib/task-key';
import { taskUrl } from '@/lib/task-url';
import { getAppUrl } from '@/app/lib/oauth/config';
import type { WikiComment } from '@/app/types/wikiTypes';
import { addPageComment, listPageComments, listPendingAgentMentions, type PendingAgentMention } from '@/server/services/wikiComments';
import { DEFAULT_AGENT, type AgentId } from '@/lib/agent-mention';
import { fetchMcpErrorData, type McpErrorData } from '@/server/reports/mcp-errors';
import type { OwnerTestRun, TestStatus } from '@/app/types/testingTypes';
import { RpcError } from '@/server/rpc/errors';
import { importScenarios } from '@/server/testing/scenarios';
import { boardRuns, runFailures } from '@/server/testing/runs';
import { findCompanies, upsertCompanyByNip, type CompanyUpsertInput, type CompanyUpsertResult, type CrmCompanySummary } from '@/server/services/crmCompanyUpsert';

/** Agent work track. */
export const AGENT_TRACKS = ['sales', 'marketing', 'tech'] as const;
export type AgentTrack = (typeof AGENT_TRACKS)[number];

/** Who executes a task: the agent alone, the agent with human approval, or a human only. */
export const AGENT_AUTONOMY = ['auto', 'approval', 'human'] as const;
export type AgentAutonomy = (typeof AGENT_AUTONOMY)[number];

/** Columns of a board created for agent work, in order. */
export const AGENT_BOARD_COLUMNS = ['Kolejka', 'Dziś', 'W toku', 'Do akceptacji', 'Gotowe'] as const;

/** Agent card fields stored on a task. */
export interface AgentFields {
     agent_track?: AgentTrack | null;
     agent_autonomy?: AgentAutonomy | null;
     agent_goal?: string | null;
     agent_context?: string | null;
     definition_of_done?: string | null;
     estimate_hours?: number | null;
     agent_output_url?: string | null;
}

/** Task fields an agent may set. */
export interface TaskInput extends AgentFields {
     title?: string;
     description?: string;
     priority?: string | null;
     status_id?: string | null;
     completed?: boolean;
     due_date?: string | null;
     assignee_email?: string | null;
}

/** Filters of `listTasks`. */
export interface TaskFilters {
     boardId?: string;
     columnId?: string;
     columnTitle?: string;
     agentTrack?: AgentTrack;
     agentAutonomy?: AgentAutonomy;
     completed?: boolean;
     query?: string;
     /** Only tasks rejected at or after this ISO time; each result carries `rejection`. */
     rejectedSince?: string;
     limit: number;
}

/** Latest rejection of a task, as found by `listTasks({ rejectedSince })`. */
export interface TaskRejection {
     at: string;
     by: string;
     /** Rejection comment: reason and the withdrawn result link. */
     comment: string;
}

/** Board as returned to tools. */
export interface BoardSummary {
     id: string;
     title: string;
     /** Board key used in task keys, e.g. `NG`. */
     key: string;
     is_owner: boolean;
}

/** Column of a board. */
export interface ColumnRow {
     id: string;
     title: string;
     order: number;
     board_id: string;
}

/** Task row as selected from the database. */
interface TaskRow extends AgentFields {
     id: string;
     number: number;
     title: string;
     description: string | null;
     board_id: string;
     column_id: string;
     status_id: string | null;
     priority: string | null;
     user_id: string | null;
     completed: boolean;
     due_date: string | null;
     parent_id: string | null;
     created_at: string;
     updated_at: string;
}

/** Task as returned to tools (ids resolved to labels). */
export interface TaskView extends AgentFields {
     id: string;
     /** Human-readable key such as `NG-12`. */
     key: string | null;
     /** Link to the task page: short `https://<app>/t/NG-12` when the task has a key. */
     url: string;
     title: string;
     description: string | null;
     board: { id: string; title: string };
     column: { id: string; title: string } | null;
     status: { id: string; label: string } | null;
     priority: string | null;
     assignee: { id: string; name: string | null; email: string } | null;
     completed: boolean;
     due_date: string | null;
     parent_id: string | null;
     created_at: string;
     updated_at: string;
}

/** Columns selected for a task. */
const TASK_SELECT = {
     id: true,
     number: true,
     title: true,
     description: true,
     board_id: true,
     column_id: true,
     status_id: true,
     priority: true,
     user_id: true,
     completed: true,
     due_date: true,
     parent_id: true,
     created_at: true,
     updated_at: true,
     agent_track: true,
     agent_autonomy: true,
     agent_goal: true,
     agent_context: true,
     definition_of_done: true,
     estimate_hours: true,
     agent_output_url: true,
} satisfies Prisma.tasksSelect;

type TaskRecord = Prisma.tasksGetPayload<{ select: typeof TASK_SELECT }>;

/** Fields copied verbatim from TaskInput to the tasks table. */
const DIRECT_FIELDS = [
     'title',
     'description',
     'completed',
     'agent_track',
     'agent_autonomy',
     'agent_goal',
     'agent_context',
     'definition_of_done',
     'estimate_hours',
     'agent_output_url',
] as const;

/**
 * Converts a selected task record to the plain row the views are built from.
 *
 * @param r - Prisma record
 * @returns Task row with ISO dates and numeric estimate
 */
function toRow(r: TaskRecord): TaskRow {
     return {
          ...r,
          title: r.title ?? '',
          agent_track: r.agent_track as AgentTrack | null,
          agent_autonomy: r.agent_autonomy as AgentAutonomy | null,
          due_date: r.due_date ? r.due_date.toISOString().slice(0, 10) : null,
          created_at: r.created_at.toISOString(),
          updated_at: r.updated_at.toISOString(),
          estimate_hours: r.estimate_hours === null ? null : Number(r.estimate_hours),
     };
}

/**
 * @param value - "YYYY-MM-DD" or null
 * @returns Date at UTC midnight, or null
 * @throws McpToolError for a malformed date
 */
function parseDueDate(value: string | null): Date | null {
     if (value === null) return null;
     const date = new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
     if (Number.isNaN(date.getTime())) throw new McpToolError('Nieprawidłowa data (oczekiwano RRRR-MM-DD).');
     return date;
}

/** Documentation page as returned to tools (content left out). */
export interface DocPageSummary {
     id: string;
     title: string;
     board_id: string;
     parent_id: string | null;
     updated_at: string | null;
}

/** Columns read for a documentation page summary. */
const DOC_PAGE_SELECT = { id: true, title: true, board_id: true, parent_id: true, updated_at: true } as const;

/**
 * Maps a page row to its summary.
 *
 * @param row - Selected page row
 * @returns Summary
 */
function toDocSummary(row: { id: string; title: string; board_id: string | null; parent_id: string | null; updated_at: Date | null }): DocPageSummary {
     return { id: row.id, title: row.title, board_id: row.board_id ?? '', parent_id: row.parent_id, updated_at: row.updated_at ? row.updated_at.toISOString() : null };
}

/**
 * Data access bound to one user.
 */
export class NokanRepository {
     private boardsCache: Map<string, BoardSummary> | null = null;
     private prioritiesCache: Array<{ id: string; label: string }> | null = null;

     /**
      * @param db - Prisma client
      * @param userId - Signed-in user
      */
     constructor(
          private readonly db: Db,
          private readonly userId: string
     ) {}

     /**
      * Failed MCP calls of this account in the last days (read-only).
      *
      * @param days - Days covered
      * @returns Raw rows for the error report
      */
     async mcpErrorData(days: number): Promise<McpErrorData> {
          return fetchMcpErrorData(this.db, { days, userId: this.userId });
     }

     /**
      * Throws unless the user may use the CRM: workspace owners only, the same
      * rule as the CRM screens and procedures.
      *
      * @throws McpToolError for everyone else
      */
     async requireCrmAccess(): Promise<void> {
          const user = await this.db.users.findUnique({ where: { id: this.userId }, select: { role: true } });
          if (user?.role !== 'OWNER') throw new McpToolError('Brak dostępu do CRM: mają go tylko właściciele przestrzeni roboczej.');
     }

     /**
      * CRM companies matching a name fragment or a NIP.
      *
      * @param query - Part of a name, or a NIP in any notation
      * @param limit - Most rows returned
      * @returns Companies ordered by name
      * @throws McpToolError without access to the CRM
      */
     async findCrmCompanies(query: string, limit: number): Promise<CrmCompanySummary[]> {
          await this.requireCrmAccess();
          return findCompanies(this.db, query, limit);
     }

     /**
      * Creates or updates the CRM company with the given NIP, with contacts and a research note.
      *
      * @param input - Validated company
      * @returns What was saved
      * @throws McpToolError without access to the CRM
      */
     async upsertCrmCompany(input: CompanyUpsertInput): Promise<CompanyUpsertResult> {
          await this.requireCrmAccess();
          return upsertCompanyByNip(this.db, this.userId, input);
     }

     /**
      * Boards the user can reach, keyed by id (cached for the request).
      *
      * @returns Map of accessible boards
      */
     async accessibleBoards(): Promise<Map<string, BoardSummary>> {
          if (this.boardsCache) return this.boardsCache;

          const [owned, memberships] = await Promise.all([
               this.db.boards.findMany({ where: { user_id: this.userId }, select: { id: true, title: true, key: true } }),
               this.db.team_members.findMany({
                    where: { user_id: this.userId },
                    select: { teams: { select: { board_id: true } } },
               }),
          ]);

          const map = new Map<string, BoardSummary>();
          for (const b of owned) map.set(b.id, { id: b.id, title: b.title ?? '', key: b.key, is_owner: true });

          const missing = new Set<string>();
          for (const m of memberships) {
               if (m.teams.board_id && !map.has(m.teams.board_id)) missing.add(m.teams.board_id);
          }
          if (missing.size) {
               const shared = await this.db.boards.findMany({ where: { id: { in: [...missing] } }, select: { id: true, title: true, key: true, user_id: true } });
               for (const b of shared) map.set(b.id, { id: b.id, title: b.title ?? '', key: b.key, is_owner: b.user_id === this.userId });
          }

          this.boardsCache = map;
          return map;
     }

     /**
      * @param boardId - Board id
      * @returns The board when accessible
      * @throws McpToolError when the board does not exist or is not accessible
      */
     async requireBoard(boardId: string): Promise<BoardSummary> {
          const board = (await this.accessibleBoards()).get(boardId);
          if (!board) throw new McpToolError('Nie znaleziono tablicy albo nie masz do niej dostępu.');
          return board;
     }

     /**
      * @returns Accessible boards sorted by title
      */
     async listBoards(): Promise<BoardSummary[]> {
          return [...(await this.accessibleBoards()).values()].sort((a, b) => a.title.localeCompare(b.title, 'pl'));
     }

     /**
      * @param boardId - Board id
      * @returns Columns ordered left to right
      */
     async listColumns(boardId: string): Promise<ColumnRow[]> {
          const rows = await this.db.columns.findMany({ where: { board_id: boardId }, select: { id: true, title: true, order: true, board_id: true }, orderBy: { order: 'asc' } });
          return rows.map((c) => ({ id: c.id, title: c.title ?? '', order: c.order ?? 0, board_id: c.board_id ?? boardId }));
     }

     /**
      * @param boardId - Board id
      * @returns Statuses of the board
      */
     async listStatuses(boardId: string): Promise<Array<{ id: string; label: string }>> {
          return this.db.statuses.findMany({ where: { board_id: boardId }, select: { id: true, label: true }, orderBy: { order_index: 'asc' } });
     }

     /**
      * @returns Global priorities (cached for the request)
      */
     async listPriorities(): Promise<Array<{ id: string; label: string }>> {
          if (!this.prioritiesCache) this.prioritiesCache = await this.db.priorities.findMany({ select: { id: true, label: true } });
          return this.prioritiesCache;
     }

     /**
      * Resolves the target column: by id, by title (case-insensitive) or the first column.
      *
      * @param boardId - Board id
      * @param ref - Column id or title
      * @returns Column
      * @throws McpToolError when the column does not exist on the board
      */
     async resolveColumn(boardId: string, ref: { columnId?: string; columnTitle?: string }): Promise<ColumnRow> {
          const columns = await this.listColumns(boardId);
          if (!columns.length) throw new McpToolError('Tablica nie ma kolumn.');
          if (ref.columnId) {
               const found = columns.find((c) => c.id === ref.columnId);
               if (!found) throw new McpToolError('Kolumna nie należy do tej tablicy.');
               return found;
          }
          if (ref.columnTitle) {
               const wanted = ref.columnTitle.toLocaleLowerCase('pl');
               const found = columns.find((c) => c.title.toLocaleLowerCase('pl') === wanted);
               if (!found) throw new McpToolError(`Brak kolumny „${ref.columnTitle}”. Dostępne: ${columns.map((c) => c.title).join(', ')}.`);
               return found;
          }
          return columns[0];
     }

     /**
      * Creates a board owned by the user, with its team (the user as member) and columns.
      *
      * @param title - Board title
      * @param columns - Column titles, left to right
      * @returns The new board and its columns
      */
     async createBoard(title: string, columns: readonly string[]): Promise<{ board: BoardSummary; columns: ColumnRow[] }> {
          const result = await this.db.$transaction(async (tx) => {
               const board = await tx.boards.create({ data: { title, user_id: this.userId }, select: { id: true, title: true, key: true } });
               const team = await tx.teams.create({ data: { board_id: board.id, name: title }, select: { id: true } });
               await tx.team_members.create({ data: { team_id: team.id, user_id: this.userId } });
               const cols = await tx.columns.createManyAndReturn({
                    data: columns.map((t, order) => ({ board_id: board.id, title: t, order })),
                    select: { id: true, title: true, order: true, board_id: true },
               });
               return { board, cols };
          });

          const summary: BoardSummary = { id: result.board.id, title: result.board.title ?? title, key: result.board.key, is_owner: true };
          this.boardsCache?.set(summary.id, summary);
          const cols = result.cols.map((c) => ({ id: c.id, title: c.title ?? '', order: c.order ?? 0, board_id: c.board_id ?? summary.id })).sort((a, b) => a.order - b.order);
          return { board: summary, columns: cols };
     }

     /**
      * Lists top-level tasks on one or all accessible boards.
      *
      * @param f - Filters
      * @returns Tasks, most recently updated first; with `rejectedSince` each has `rejection`
      */
     async listTasks(f: TaskFilters): Promise<Array<TaskView & { rejection?: TaskRejection | null }>> {
          const boards = await this.accessibleBoards();
          const boardIds = f.boardId ? [(await this.requireBoard(f.boardId)).id] : [...boards.keys()];
          if (!boardIds.length) return [];

          let columnId = f.columnId;
          if (f.columnTitle) {
               if (!f.boardId) throw new McpToolError('column_title wymaga board_id.');
               columnId = (await this.resolveColumn(f.boardId, { columnTitle: f.columnTitle })).id;
          }

          const where: Prisma.tasksWhereInput = { board_id: { in: boardIds }, parent_id: null };
          if (columnId) where.column_id = columnId;
          if (f.agentTrack) where.agent_track = f.agentTrack;
          if (f.agentAutonomy) where.agent_autonomy = f.agentAutonomy;
          if (f.completed !== undefined) where.completed = f.completed;
          if (f.query) {
               const key = parseTaskKey(f.query);
               const keyBoard = key ? [...boards.values()].find((b) => b.key === key.boardKey && boardIds.includes(b.id)) : undefined;
               if (key && keyBoard) {
                    where.board_id = keyBoard.id;
                    where.number = key.number;
               } else where.title = { contains: f.query, mode: 'insensitive' };
          }

          if (f.rejectedSince) where.task_comments = { some: { source: REJECTION_SOURCE, created_at: { gte: new Date(f.rejectedSince) } } };

          const rows = await this.db.tasks.findMany({ where, select: TASK_SELECT, orderBy: { updated_at: 'desc' }, take: f.limit });
          const views = await this.toViews(rows.map(toRow));
          return f.rejectedSince ? this.withRejections(views) : views;
     }

     /**
      * Attaches the latest rejection comment to each task.
      *
      * @param views - Tasks
      * @returns The same tasks with `rejection`
      */
     private async withRejections(views: TaskView[]): Promise<Array<TaskView & { rejection: TaskRejection | null }>> {
          if (!views.length) return [];
          const comments = await this.db.task_comments.findMany({
               where: { task_id: { in: views.map((v) => v.id) }, source: REJECTION_SOURCE },
               select: { task_id: true, content: true, created_at: true, users: { select: { name: true, email: true } } },
               orderBy: { created_at: 'desc' },
          });
          const latest = new Map<string, TaskRejection>();
          for (const c of comments) {
               if (!c.task_id || latest.has(c.task_id)) continue;
               latest.set(c.task_id, { at: c.created_at ? c.created_at.toISOString() : '', by: c.users?.name || c.users?.email || 'nieznany', comment: c.content });
          }
          return views.map((v) => ({ ...v, rejection: latest.get(v.id) ?? null }));
     }

     /**
      * @param taskRef - Task id or key (e.g. `NG-12`)
      * @returns The task when it is on an accessible board
      * @throws McpToolError otherwise
      */
     async getTask(taskRef: string): Promise<TaskView> {
          const row = await this.requireTaskRow(taskRef);
          return (await this.toViews([row]))[0];
     }

     /**
      * Creates a task at the end of a column.
      *
      * @param boardId - Board id
      * @param column - Column reference (default: first column)
      * @param input - Task fields (title required)
      * @param parentId - Parent task (id or key) for a subtask
      * @returns Created task
      */
     async createTask(boardId: string, column: { columnId?: string; columnTitle?: string }, input: TaskInput & { title: string }, parentId?: string): Promise<TaskView> {
          await this.requireBoard(boardId);
          const target = await this.resolveColumn(boardId, column);
          const parent = parentId ? await this.requireTaskRow(parentId) : null;
          if (parent) {
               if (parent.board_id !== boardId) throw new McpToolError('Zadanie nadrzędne jest na innej tablicy.');
               if (parent.parent_id) throw new McpToolError('Podzadanie nie może mieć własnych podzadań.');
          }
          const fields = await this.toColumns(boardId, input);
          if (fields.status_id === undefined) fields.status_id = (await this.listStatuses(boardId))[0]?.id ?? null;

          const created = await this.db.tasks.create({
               data: {
                    ...fields,
                    title: input.title,
                    board_id: boardId,
                    column_id: target.id,
                    description: input.description ?? '',
                    completed: input.completed ?? false,
                    sort_order: await this.nextSortOrder(target.id),
                    type: 'task',
                    created_by: this.userId,
                    parent_id: parent?.id ?? null,
               } as Prisma.tasksUncheckedCreateInput,
               select: TASK_SELECT,
          });
          return (await this.toViews([toRow(created)]))[0];
     }

     /**
      * Updates task fields (null clears a field).
      *
      * @param taskRef - Task id or key
      * @param input - Fields to change
      * @returns Updated task
      * @throws McpToolError when nothing would change
      */
     async updateTask(taskRef: string, input: TaskInput): Promise<TaskView> {
          const row = await this.requireTaskRow(taskRef);
          const updates = await this.toColumns(row.board_id, input);
          if (!Object.keys(updates).length) throw new McpToolError('Podaj przynajmniej jedno pole do zmiany.');
          const updated = await this.db.tasks.update({ where: { id: row.id }, data: updates as Prisma.tasksUncheckedUpdateInput, select: TASK_SELECT });
          return (await this.toViews([toRow(updated)]))[0];
     }

     /**
      * Moves a task to the end of another column on the same board. Entering a done column
      * completes the task and leaving one reopens it.
      *
      * @param taskRef - Task id or key
      * @param column - Target column reference
      * @returns Moved task and the source column title
      */
     async moveTask(taskRef: string, column: { columnId?: string; columnTitle?: string }): Promise<{ task: TaskView; from: string | null }> {
          const row = await this.requireTaskRow(taskRef);
          if (!column.columnId && !column.columnTitle) throw new McpToolError('Podaj column_id albo column_title.');
          const columns = await this.listColumns(row.board_id);
          const from = columns.find((c) => c.id === row.column_id)?.title ?? null;
          const target = await this.resolveColumn(row.board_id, column);
          if (target.id === row.column_id) return { task: (await this.toViews([row]))[0], from };
          // A move into or out of a done column carries the completed flag, as on the board
          const subject = await this.db.tasks.findUniqueOrThrow({ where: { id: row.id }, select: { id: true, type: true, completed: true } });
          const completed = await completionForMove(this.db, subject, row.column_id, target.id);
          const moved = await this.db.tasks.update({
               where: { id: row.id },
               data: { column_id: target.id, sort_order: await this.nextSortOrder(target.id), ...(completed !== undefined && { completed }) },
               select: TASK_SELECT,
          });
          return { task: (await this.toViews([toRow(moved)]))[0], from };
     }

     /**
      * @param taskRef - Task id or key
      * @param limit - Maximum number of comments (newest)
      * @returns Comments, oldest first
      */
     async listComments(taskRef: string, limit = 20): Promise<Array<{ id: string; content: string; author: string; source: string; created_at: string }>> {
          const task = await this.requireTaskRow(taskRef);
          const rows = await this.db.task_comments.findMany({
               where: { task_id: task.id },
               select: { id: true, content: true, created_at: true, source: true, author_email: true, users: { select: { name: true, email: true } } },
               orderBy: { created_at: 'desc' },
               take: limit,
          });
          return rows.reverse().map((r) => ({
               id: r.id,
               content: r.content,
               author: r.users?.name || r.users?.email || r.author_email || 'API',
               source: r.source ?? 'user',
               created_at: r.created_at ? r.created_at.toISOString() : '',
          }));
     }

     /**
      * Adds a comment as the signed-in user (source "mcp").
      *
      * @param taskRef - Task id or key
      * @param content - Comment text
      * @returns Created comment id
      */
     async addComment(taskRef: string, content: string): Promise<{ id: string }> {
          const task = await this.requireTaskRow(taskRef);
          return this.db.task_comments.create({ data: { task_id: task.id, user_id: this.userId, content, source: 'mcp' }, select: { id: true } });
     }

     /**
      * Documentation pages of a board, in tree order (no content).
      *
      * @param boardId - Board id
      * @returns Pages with their parent ids
      * @throws McpToolError when the board is not accessible
      */
     async listDocPages(boardId: string): Promise<DocPageSummary[]> {
          await this.requireBoard(boardId);
          const rows = await this.db.wiki_pages.findMany({
               where: { board_id: boardId },
               select: DOC_PAGE_SELECT,
               orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }],
          });
          return rows.map(toDocSummary);
     }

     /**
      * Loads manual test scenarios from a documentation page and its subpages.
      *
      * @param boardId - Board id
      * @param pageId - Root page of the scenarios
      * @returns Number of scenarios read
      * @throws McpToolError when the board is not accessible or the document is not readable
      */
     async importTestScenarios(boardId: string, pageId: string): Promise<{ count: number }> {
          await this.requireBoard(boardId);
          return importScenarios(this.db, boardId, pageId).catch((err: unknown) => {
               throw err instanceof RpcError ? new McpToolError(err.message) : err;
          });
     }

     /**
      * Test runs of a board; for one run also its failures.
      *
      * @param boardId - Board id
      * @param runId - Run to read in detail
      * @returns Runs without invitation links, and failures
      * @throws McpToolError when the board is not accessible
      */
     async testResults(boardId: string, runId?: string): Promise<{ runs: Array<Omit<OwnerTestRun, 'invite_url'>>; failures?: Array<{ code: string; title: string; status: TestStatus; note: string | null; device: string | null; images: number; task_id: string | null }> }> {
          await this.requireBoard(boardId);
          const runs = (await boardRuns(this.db, boardId)).filter((r) => !runId || r.id === runId).map(({ id, title, counts, created_at, finished_at, closed_at, tester_email, tester_name, invite_expired }) => ({ id, title, counts, created_at, finished_at, closed_at, tester_email, tester_name, invite_expired }));
          if (!runId) return { runs };
          if (runs.length === 0) throw new McpToolError('Nie ma takiego testu na tej tablicy.');
          return { runs, failures: await runFailures(this.db, runId) };
     }

     /**
      * Creates a documentation page at the end of its siblings.
      *
      * @param boardId - Board the page belongs to
      * @param input - Title, BlockNote content and optional parent page
      * @returns The new page
      * @throws McpToolError when the board or the parent is not accessible
      */
     async createDocPage(boardId: string, input: { title: string; content: object; parentId?: string }): Promise<DocPageSummary> {
          await this.requireBoard(boardId);
          if (input.parentId) {
               const parent = await this.requireDocPage(input.parentId);
               if (parent.board_id !== boardId) throw new McpToolError('Strona nadrzędna należy do innej tablicy.');
          }
          const last = await this.db.wiki_pages.findFirst({
               where: input.parentId ? { parent_id: input.parentId } : { parent_id: null, board_id: boardId },
               orderBy: { sort_order: 'desc' },
               select: { sort_order: true },
          });
          const row = await this.db.wiki_pages.create({
               data: {
                    title: input.title,
                    content: input.content,
                    board_id: boardId,
                    parent_id: input.parentId ?? null,
                    created_by: this.userId,
                    updated_by: this.userId,
                    sort_order: (last?.sort_order ?? -1) + 1,
               },
               select: DOC_PAGE_SELECT,
          });
          return toDocSummary(row);
     }

     /**
      * Replaces the title and/or content of a documentation page.
      *
      * @param pageId - Page id
      * @param input - New title and/or BlockNote content
      * @returns The updated page
      * @throws McpToolError when the page is missing or not accessible
      */
     async updateDocPage(pageId: string, input: { title?: string; content?: object }): Promise<DocPageSummary> {
          await this.requireDocPage(pageId);
          const data: { title?: string; content?: object; updated_by: string; updated_at: Date } = { updated_by: this.userId, updated_at: new Date() };
          if (input.title !== undefined) data.title = input.title;
          if (input.content !== undefined) data.content = input.content;
          const row = await this.db.wiki_pages.update({ where: { id: pageId }, data, select: DOC_PAGE_SELECT });
          return toDocSummary(row);
     }

     /**
      * Comments of a board documentation page, oldest first.
      *
      * @param pageId - Page id
      * @returns The page, its comments and its content (to resolve pinned blocks)
      * @throws McpToolError when the page is missing or not accessible
      */
     async listDocComments(pageId: string): Promise<{ page: DocPageSummary; comments: WikiComment[]; content: unknown }> {
          await this.requireDocPage(pageId);
          const [page, comments] = await Promise.all([
               this.db.wiki_pages.findUniqueOrThrow({ where: { id: pageId }, select: { ...DOC_PAGE_SELECT, content: true } }),
               listPageComments(this.db, pageId),
          ]);
          return { page: toDocSummary(page), comments, content: page.content };
     }

     /**
      * Mentions of one agent (@Midas by default, or @Calliope) in documentation
      * comments that this agent has not answered through MCP yet, oldest first.
      *
      * @param boardId - Only this board (default: every accessible board)
      * @param limit - Maximum number of mentions
      * @param agent - Agent whose queue to read
      * @returns Mentions with their threads and pages
      */
     async listDocMentions(boardId?: string, limit = 50, agent: AgentId = DEFAULT_AGENT): Promise<PendingAgentMention[]> {
          const boardIds = boardId ? [(await this.requireBoard(boardId)).id] : [...(await this.accessibleBoards()).keys()];
          return listPendingAgentMentions(this.db, boardIds, limit, agent);
     }

     /**
      * Answers in a documentation comment's thread as the signed-in user
      * (source "mcp") on behalf of an agent; that agent's waiting mentions in
      * the thread become handled.
      *
      * @param commentId - Any comment of the thread
      * @param content - Reply text
      * @param agent - Agent answering (default: Midas)
      * @returns The reply and its page
      * @throws McpToolError when the comment is missing or not accessible
      */
     async replyToDocComment(commentId: string, content: string, agent: AgentId = DEFAULT_AGENT): Promise<{ comment: WikiComment; page: DocPageSummary }> {
          const target = await this.db.wiki_comments.findUnique({ where: { id: commentId }, select: { id: true, page_id: true, page: { select: DOC_PAGE_SELECT } } });
          const boards = await this.accessibleBoards();
          if (!target || !target.page.board_id || !boards.has(target.page.board_id)) throw new McpToolError('Nie znaleziono komentarza w dokumentacji albo nie masz do niego dostępu.');
          if (!content.trim()) throw new McpToolError('Treść odpowiedzi jest pusta.');
          const comment = await addPageComment(this.db, { pageId: target.page_id, parentId: target.id, userId: this.userId, content, source: 'mcp', agent });
          return { comment, page: toDocSummary(target.page) };
     }

     /**
      * Loads a board documentation page and checks its board is accessible.
      * Workspace pages (no board) are out of reach for MCP.
      *
      * @param pageId - Page id
      * @returns Page id and board id
      * @throws McpToolError when missing or not accessible
      */
     private async requireDocPage(pageId: string): Promise<{ id: string; board_id: string }> {
          const page = await this.db.wiki_pages.findUnique({ where: { id: pageId }, select: { id: true, board_id: true } });
          const boards = await this.accessibleBoards();
          if (!page || !page.board_id || !boards.has(page.board_id)) throw new McpToolError('Nie znaleziono strony dokumentacji albo nie masz do niej dostępu.');
          return { id: page.id, board_id: page.board_id };
     }

     /**
      * Loads a task row by id or key (e.g. `NG-12`) and checks its board is accessible.
      *
      * @param taskRef - Task id or key
      * @returns Task row
      * @throws McpToolError when missing or not accessible
      */
     private async requireTaskRow(taskRef: string): Promise<TaskRow> {
          const boards = await this.accessibleBoards();
          const key = parseTaskKey(taskRef);
          const board = key ? [...boards.values()].find((b) => b.key === key.boardKey) : undefined;
          const where: Prisma.tasksWhereUniqueInput | null = key
               ? board
                    ? { board_id_number: { board_id: board.id, number: key.number } }
                    : null
               : { id: taskRef };
          const row = where ? await this.db.tasks.findUnique({ where, select: TASK_SELECT }).catch(() => null) : null;
          if (!row || !boards.has(row.board_id)) {
               throw new McpToolError('Nie znaleziono zadania albo nie masz do niego dostępu.');
          }
          return toRow(row);
     }

     /**
      * @param columnId - Column id
      * @returns sort_order placing a task at the end of the column
      */
     private async nextSortOrder(columnId: string): Promise<number> {
          const agg = await this.db.tasks.aggregate({ where: { column_id: columnId }, _max: { sort_order: true } });
          return (agg._max.sort_order ?? -1) + 1;
     }

     /**
      * Maps TaskInput to table columns, resolving labels and checking references.
      *
      * @param boardId - Board the task is on
      * @param input - Task fields
      * @returns Column values (only the provided fields)
      */
     private async toColumns(boardId: string, input: TaskInput): Promise<Record<string, unknown>> {
          const out: Record<string, unknown> = {};
          for (const key of DIRECT_FIELDS) if (input[key] !== undefined) out[key] = input[key];
          if (input.due_date !== undefined) out.due_date = parseDueDate(input.due_date);

          if (input.priority !== undefined) {
               if (input.priority === null) out.priority = null;
               else {
                    const wanted = input.priority.toLocaleLowerCase('pl');
                    const priorities = await this.listPriorities();
                    const found = priorities.find((p) => p.label.toLocaleLowerCase('pl') === wanted);
                    if (!found) throw new McpToolError(`Nieznany priorytet „${input.priority}”. Dostępne: ${priorities.map((p) => p.label).join(', ')}.`);
                    out.priority = found.id;
               }
          }
          if (input.status_id !== undefined) {
               if (input.status_id !== null && !(await this.listStatuses(boardId)).some((s) => s.id === input.status_id)) {
                    throw new McpToolError('Status nie należy do tej tablicy.');
               }
               out.status_id = input.status_id;
          }
          if (input.assignee_email !== undefined) {
               out.user_id = input.assignee_email === null ? null : await this.boardUserIdByEmail(boardId, input.assignee_email);
          }
          return out;
     }

     /**
      * Finds a user by e-mail who can reach the board.
      *
      * @param boardId - Board id
      * @param email - E-mail address
      * @returns User id
      * @throws McpToolError when no such user has access to the board
      */
     private async boardUserIdByEmail(boardId: string, email: string): Promise<string> {
          const denied = new McpToolError('Ta osoba nie ma dostępu do tablicy (albo nie ma konta w Nokanie).');
          const user = await this.db.users.findFirst({ where: { email: { equals: email.trim(), mode: 'insensitive' } }, select: { id: true } });
          if (!user) throw denied;
          if (user.id === this.userId) return user.id;

          const [board, membership] = await Promise.all([
               this.db.boards.findFirst({ where: { id: boardId, user_id: user.id }, select: { id: true } }),
               this.db.team_members.findFirst({
                    where: { user_id: user.id, teams: { board_id: boardId } },
                    select: { id: true },
               }),
          ]);
          if (!board && !membership) throw denied;
          return user.id;
     }

     /**
      * Resolves ids in task rows to names and labels.
      *
      * @param rows - Task rows
      * @returns Task views
      */
     private async toViews(rows: TaskRow[]): Promise<TaskView[]> {
          if (!rows.length) return [];
          const boards = await this.accessibleBoards();
          const boardIds = [...new Set(rows.map((r) => r.board_id))];
          const userIds = [...new Set(rows.map((r) => r.user_id).filter((id): id is string => !!id))];
          const [columnRows, statusRows, priorities, userRows] = await Promise.all([
               this.db.columns.findMany({ where: { board_id: { in: boardIds } }, select: { id: true, title: true } }),
               this.db.statuses.findMany({ where: { board_id: { in: boardIds } }, select: { id: true, label: true } }),
               this.listPriorities(),
               userIds.length ? this.db.users.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, email: true } }) : Promise.resolve([]),
          ]);
          const columns = new Map(columnRows.map((c) => [c.id, c.title ?? '']));
          const statuses = new Map(statusRows.map((s) => [s.id, s.label]));
          const priorityLabels = new Map(priorities.map((p) => [p.id, p.label]));
          const users = new Map(userRows.map((u) => [u.id, { id: u.id, name: u.name ?? null, email: u.email }]));

          const appUrl = getAppUrl();
          return rows.map((r) => {
               const key = formatTaskKey(boards.get(r.board_id)?.key, r.number);
               return {
                    id: r.id,
                    key,
                    url: taskUrl(appUrl, r.board_id, key ?? r.id),
                    title: r.title,
                    description: r.description,
                    board: { id: r.board_id, title: boards.get(r.board_id)?.title ?? '' },
                    column: columns.has(r.column_id) ? { id: r.column_id, title: columns.get(r.column_id)! } : null,
                    status: r.status_id && statuses.has(r.status_id) ? { id: r.status_id, label: statuses.get(r.status_id)! } : null,
                    priority: r.priority ? (priorityLabels.get(r.priority) ?? null) : null,
                    assignee: r.user_id ? (users.get(r.user_id) ?? null) : null,
                    completed: r.completed,
                    due_date: r.due_date,
                    parent_id: r.parent_id,
                    agent_track: r.agent_track ?? null,
                    agent_autonomy: r.agent_autonomy ?? null,
                    agent_goal: r.agent_goal ?? null,
                    agent_context: r.agent_context ?? null,
                    definition_of_done: r.definition_of_done ?? null,
                    estimate_hours: r.estimate_hours ?? null,
                    agent_output_url: r.agent_output_url ?? null,
                    created_at: r.created_at,
                    updated_at: r.updated_at,
               };
          });
     }
}
