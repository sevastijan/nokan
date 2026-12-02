/**
 * Data access for the MCP tools, scoped to the boards the signed-in user can
 * reach (boards they own, plus boards of teams they belong to). Every read
 * and write checks that scope; the service role client bypasses RLS, so this
 * class is the access boundary.
 *
 * @module lib/mcp/repository
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { McpToolError } from './errors';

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
     limit: number;
}

/** Board as returned to tools. */
export interface BoardSummary {
     id: string;
     title: string;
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

const TASK_COLUMNS =
     'id, title, description, board_id, column_id, status_id, priority, user_id, completed, due_date, parent_id, created_at, updated_at, agent_track, agent_autonomy, agent_goal, agent_context, definition_of_done, estimate_hours, agent_output_url';

/** Fields copied verbatim from TaskInput to the tasks table. */
const DIRECT_FIELDS = [
     'title',
     'description',
     'completed',
     'due_date',
     'agent_track',
     'agent_autonomy',
     'agent_goal',
     'agent_context',
     'definition_of_done',
     'estimate_hours',
     'agent_output_url',
] as const;

/**
 * Throws a generic internal error for a failed query (details are logged, not returned).
 *
 * @param error - Supabase error
 * @param what - Short label of the operation
 */
function check(error: { message: string } | null, what: string): void {
     if (error) throw new Error(`${what}: ${error.message}`);
}

/**
 * Data access bound to one user.
 */
export class NokanRepository {
     private boardsCache: Map<string, BoardSummary> | null = null;
     private prioritiesCache: Array<{ id: string; label: string }> | null = null;

     /**
      * @param db - Supabase client with the service role key
      * @param userId - Signed-in user
      */
     constructor(
          private readonly db: SupabaseClient,
          private readonly userId: string
     ) {}

     /**
      * Boards the user can reach, keyed by id (cached for the request).
      *
      * @returns Map of accessible boards
      */
     async accessibleBoards(): Promise<Map<string, BoardSummary>> {
          if (this.boardsCache) return this.boardsCache;

          const { data: memberships, error: tmError } = await this.db.from('team_members').select('team_id').eq('user_id', this.userId);
          check(tmError, 'team_members');
          const teamIds = ((memberships ?? []) as Array<{ team_id: string | null }>).map((m) => m.team_id).filter((id): id is string => !!id);

          const boardIds = new Set<string>();
          if (teamIds.length) {
               const [{ data: teams, error: tError }, { data: links, error: lError }] = await Promise.all([
                    this.db.from('teams').select('board_id').in('id', teamIds),
                    this.db.from('team_boards').select('board_id').in('team_id', teamIds),
               ]);
               check(tError, 'teams');
               check(lError, 'team_boards');
               for (const row of [...(teams ?? []), ...(links ?? [])] as Array<{ board_id: string | null }>) if (row.board_id) boardIds.add(row.board_id);
          }

          const { data: owned, error: oError } = await this.db.from('boards').select('id, title, user_id').eq('user_id', this.userId);
          check(oError, 'boards (owned)');

          const map = new Map<string, BoardSummary>();
          for (const b of owned ?? []) map.set(b.id, { id: b.id, title: b.title, is_owner: true });

          const missing = [...boardIds].filter((id) => !map.has(id));
          if (missing.length) {
               const { data: shared, error: sError } = await this.db.from('boards').select('id, title, user_id').in('id', missing);
               check(sError, 'boards (shared)');
               for (const b of shared ?? []) map.set(b.id, { id: b.id, title: b.title, is_owner: b.user_id === this.userId });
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
          const { data, error } = await this.db.from('columns').select('id, title, order, board_id').eq('board_id', boardId).order('order', { ascending: true });
          check(error, 'columns');
          return (data ?? []) as ColumnRow[];
     }

     /**
      * @param boardId - Board id
      * @returns Statuses of the board
      */
     async listStatuses(boardId: string): Promise<Array<{ id: string; label: string }>> {
          const { data, error } = await this.db.from('statuses').select('id, label, order_index').eq('board_id', boardId).order('order_index', { ascending: true });
          check(error, 'statuses');
          return ((data ?? []) as Array<{ id: string; label: string }>).map((s) => ({ id: s.id, label: s.label }));
     }

     /**
      * @returns Global priorities (cached for the request)
      */
     async listPriorities(): Promise<Array<{ id: string; label: string }>> {
          if (this.prioritiesCache) return this.prioritiesCache;
          const { data, error } = await this.db.from('priorities').select('id, label');
          check(error, 'priorities');
          const priorities = ((data ?? []) as Array<{ id: string; label: string }>).map((p) => ({ id: p.id, label: p.label }));
          this.prioritiesCache = priorities;
          return priorities;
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
          const { data: board, error } = await this.db.from('boards').insert({ title, user_id: this.userId }).select('id, title').single();
          check(error, 'boards insert');
          const { data: team, error: teamError } = await this.db.from('teams').insert({ board_id: board!.id, name: title }).select('id').single();
          check(teamError, 'teams insert');
          const { error: memberError } = await this.db.from('team_members').insert({ team_id: team!.id, user_id: this.userId });
          check(memberError, 'team_members insert');
          const { data: cols, error: colError } = await this.db
               .from('columns')
               .insert(columns.map((t, order) => ({ board_id: board!.id, title: t, order })))
               .select('id, title, order, board_id');
          check(colError, 'columns insert');

          const summary: BoardSummary = { id: board!.id, title: board!.title, is_owner: true };
          this.boardsCache?.set(summary.id, summary);
          return { board: summary, columns: ((cols ?? []) as ColumnRow[]).sort((a, b) => a.order - b.order) };
     }

     /**
      * Lists top-level tasks on one or all accessible boards.
      *
      * @param f - Filters
      * @returns Tasks, newest first
      */
     async listTasks(f: TaskFilters): Promise<TaskView[]> {
          const boards = await this.accessibleBoards();
          let boardIds: string[];
          if (f.boardId) boardIds = [(await this.requireBoard(f.boardId)).id];
          else boardIds = [...boards.keys()];
          if (!boardIds.length) return [];

          let columnId = f.columnId;
          if (f.columnTitle) {
               if (!f.boardId) throw new McpToolError('column_title wymaga board_id.');
               columnId = (await this.resolveColumn(f.boardId, { columnTitle: f.columnTitle })).id;
          }

          let q = this.db.from('tasks').select(TASK_COLUMNS).in('board_id', boardIds).is('parent_id', null).order('updated_at', { ascending: false }).limit(f.limit);
          if (columnId) q = q.eq('column_id', columnId);
          if (f.agentTrack) q = q.eq('agent_track', f.agentTrack);
          if (f.agentAutonomy) q = q.eq('agent_autonomy', f.agentAutonomy);
          if (f.completed !== undefined) q = q.eq('completed', f.completed);
          if (f.query) q = q.ilike('title', `%${f.query.replace(/[%_\\]/g, (c) => `\\${c}`)}%`);

          const { data, error } = await q;
          check(error, 'tasks list');
          return this.toViews((data ?? []) as TaskRow[]);
     }

     /**
      * @param taskId - Task id
      * @returns The task when it is on an accessible board
      * @throws McpToolError otherwise
      */
     async getTask(taskId: string): Promise<TaskView> {
          const row = await this.requireTaskRow(taskId);
          return (await this.toViews([row]))[0];
     }

     /**
      * Creates a task at the end of a column.
      *
      * @param boardId - Board id
      * @param column - Column reference (default: first column)
      * @param input - Task fields (title required)
      * @param parentId - Parent task for a subtask
      * @returns Created task
      */
     async createTask(boardId: string, column: { columnId?: string; columnTitle?: string }, input: TaskInput & { title: string }, parentId?: string): Promise<TaskView> {
          await this.requireBoard(boardId);
          const target = await this.resolveColumn(boardId, column);
          if (parentId) {
               const parent = await this.requireTaskRow(parentId);
               if (parent.board_id !== boardId) throw new McpToolError('Zadanie nadrzędne jest na innej tablicy.');
               if (parent.parent_id) throw new McpToolError('Podzadanie nie może mieć własnych podzadań.');
          }
          const payload: Record<string, unknown> = {
               ...(await this.toColumns(boardId, input)),
               board_id: boardId,
               column_id: target.id,
               description: input.description ?? '',
               completed: input.completed ?? false,
               sort_order: await this.nextSortOrder(target.id),
               type: 'task',
               created_by: this.userId,
               parent_id: parentId ?? null,
          };
          if (payload.status_id === undefined) payload.status_id = (await this.listStatuses(boardId))[0]?.id ?? null;

          const { data, error } = await this.db.from('tasks').insert(payload).select(TASK_COLUMNS).single();
          check(error, 'tasks insert');
          return (await this.toViews([data as TaskRow]))[0];
     }

     /**
      * Updates task fields (null clears a field).
      *
      * @param taskId - Task id
      * @param input - Fields to change
      * @returns Updated task
      * @throws McpToolError when nothing would change
      */
     async updateTask(taskId: string, input: TaskInput): Promise<TaskView> {
          const row = await this.requireTaskRow(taskId);
          const updates = await this.toColumns(row.board_id, input);
          if (!Object.keys(updates).length) throw new McpToolError('Podaj przynajmniej jedno pole do zmiany.');
          const { data, error } = await this.db.from('tasks').update(updates).eq('id', taskId).select(TASK_COLUMNS).single();
          check(error, 'tasks update');
          return (await this.toViews([data as TaskRow]))[0];
     }

     /**
      * Moves a task to the end of another column on the same board.
      *
      * @param taskId - Task id
      * @param column - Target column reference
      * @returns Moved task and the source column title
      */
     async moveTask(taskId: string, column: { columnId?: string; columnTitle?: string }): Promise<{ task: TaskView; from: string | null }> {
          const row = await this.requireTaskRow(taskId);
          if (!column.columnId && !column.columnTitle) throw new McpToolError('Podaj column_id albo column_title.');
          const columns = await this.listColumns(row.board_id);
          const from = columns.find((c) => c.id === row.column_id)?.title ?? null;
          const target = await this.resolveColumn(row.board_id, column);
          if (target.id === row.column_id) return { task: (await this.toViews([row]))[0], from };
          const { data, error } = await this.db
               .from('tasks')
               .update({ column_id: target.id, sort_order: await this.nextSortOrder(target.id) })
               .eq('id', taskId)
               .select(TASK_COLUMNS)
               .single();
          check(error, 'tasks move');
          return { task: (await this.toViews([data as TaskRow]))[0], from };
     }

     /**
      * @param taskId - Task id
      * @param limit - Maximum number of comments (newest)
      * @returns Comments, oldest first
      */
     async listComments(taskId: string, limit = 20): Promise<Array<{ id: string; content: string; author: string; source: string; created_at: string }>> {
          await this.requireTaskRow(taskId);
          const { data, error } = await this.db
               .from('task_comments')
               .select('id, content, created_at, user_id, source, author_email')
               .eq('task_id', taskId)
               .order('created_at', { ascending: false })
               .limit(limit);
          check(error, 'task_comments');
          const rows = (data ?? []) as Array<{ id: string; content: string; created_at: string; user_id: string | null; source: string | null; author_email: string | null }>;
          const users = await this.usersById(rows.map((r) => r.user_id));
          return rows.reverse().map((r) => {
               const user = r.user_id ? users.get(r.user_id) : undefined;
               return {
                    id: r.id,
                    content: r.content,
                    author: user?.name || user?.email || r.author_email || 'API',
                    source: r.source ?? 'user',
                    created_at: r.created_at,
               };
          });
     }

     /**
      * Adds a comment as the signed-in user (source "mcp").
      *
      * @param taskId - Task id
      * @param content - Comment text
      * @returns Created comment id
      */
     async addComment(taskId: string, content: string): Promise<{ id: string }> {
          await this.requireTaskRow(taskId);
          const { data, error } = await this.db.from('task_comments').insert({ task_id: taskId, user_id: this.userId, content, source: 'mcp' }).select('id').single();
          check(error, 'task_comments insert');
          return { id: data!.id as string };
     }

     /**
      * Loads a task row and checks its board is accessible.
      *
      * @param taskId - Task id
      * @returns Task row
      * @throws McpToolError when missing or not accessible
      */
     private async requireTaskRow(taskId: string): Promise<TaskRow> {
          const { data, error } = await this.db.from('tasks').select(TASK_COLUMNS).eq('id', taskId).maybeSingle();
          check(error, 'tasks get');
          const row = data as TaskRow | null;
          if (!row || !(await this.accessibleBoards()).has(row.board_id)) {
               throw new McpToolError('Nie znaleziono zadania albo nie masz do niego dostępu.');
          }
          return row;
     }

     /**
      * @param columnId - Column id
      * @returns sort_order placing a task at the end of the column
      */
     private async nextSortOrder(columnId: string): Promise<number> {
          const { data } = await this.db.from('tasks').select('sort_order').eq('column_id', columnId).order('sort_order', { ascending: false }).limit(1).maybeSingle();
          return ((data?.sort_order as number | null) ?? -1) + 1;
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
          const { data: user, error } = await this.db.from('users').select('id').eq('email', email.trim().toLowerCase()).maybeSingle();
          check(error, 'users by email');
          const denied = new McpToolError('Ta osoba nie ma dostępu do tablicy (albo nie ma konta w Nokanie).');
          if (!user) throw denied;
          if (user.id === this.userId) return user.id as string;

          const { data: board } = await this.db.from('boards').select('user_id').eq('id', boardId).maybeSingle();
          if (board?.user_id === user.id) return user.id as string;
          const { data: memberships } = await this.db.from('team_members').select('team_id').eq('user_id', user.id);
          const teamIds = ((memberships ?? []) as Array<{ team_id: string }>).map((m) => m.team_id);
          if (!teamIds.length) throw denied;
          const [{ data: teams }, { data: links }] = await Promise.all([
               this.db.from('teams').select('id').in('id', teamIds).eq('board_id', boardId),
               this.db.from('team_boards').select('team_id').in('team_id', teamIds).eq('board_id', boardId),
          ]);
          if (!teams?.length && !links?.length) throw denied;
          return user.id as string;
     }

     /**
      * @param ids - User ids (nulls ignored)
      * @returns Users keyed by id
      */
     private async usersById(ids: Array<string | null>): Promise<Map<string, { id: string; name: string | null; email: string }>> {
          const unique = [...new Set(ids.filter((id): id is string => !!id))];
          if (!unique.length) return new Map();
          const { data, error } = await this.db.from('users').select('id, name, email').in('id', unique);
          check(error, 'users');
          return new Map(((data ?? []) as Array<{ id: string; name: string | null; email: string }>).map((u) => [u.id, { id: u.id, name: u.name ?? null, email: u.email }]));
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
          const [columnsRes, statusesRes, priorities, users] = await Promise.all([
               this.db.from('columns').select('id, title').in('board_id', boardIds),
               this.db.from('statuses').select('id, label').in('board_id', boardIds),
               this.listPriorities(),
               this.usersById(rows.map((r) => r.user_id)),
          ]);
          check(columnsRes.error, 'columns');
          check(statusesRes.error, 'statuses');
          const columns = new Map<string, string>(((columnsRes.data ?? []) as Array<{ id: string; title: string }>).map((c) => [c.id, c.title]));
          const statuses = new Map<string, string>(((statusesRes.data ?? []) as Array<{ id: string; label: string }>).map((s) => [s.id, s.label]));
          const priorityLabels = new Map(priorities.map((p) => [p.id, p.label]));

          return rows.map((r) => ({
               id: r.id,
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
               estimate_hours: r.estimate_hours === null || r.estimate_hours === undefined ? null : Number(r.estimate_hours),
               agent_output_url: r.agent_output_url ?? null,
               created_at: r.created_at,
               updated_at: r.updated_at,
          }));
     }
}
