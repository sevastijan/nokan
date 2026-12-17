/**
 * Argument fields shared by several task tools, and text formatting of tasks.
 *
 * @module lib/mcp/tools/fields
 */

import { AGENT_AUTONOMY, AGENT_TRACKS, type AgentAutonomy, type AgentTrack, type TaskInput, type TaskView } from '../repository';
import { McpToolError } from '../errors';
import { date, describe, nullable, num, oneOf, optional, str, uuid, bool } from '../schema';

/** Editable task fields (create and update). */
export const taskFields = {
     description: optional(describe(str({ min: 0, max: 20_000 }), 'Opis zadania (markdown).')),
     priority: optional(describe(nullable(str({ max: 50 })), 'Etykieta priorytetu, np. "High". null czyści.')),
     status_id: optional(describe(nullable(uuid()), 'Status z get_board. null czyści.')),
     due_date: optional(describe(nullable(date()), 'Termin RRRR-MM-DD. null czyści.')),
     assignee_email: optional(describe(nullable(str({ max: 255 })), 'E-mail osoby z dostępem do tablicy. null zdejmuje przypisanie.')),
     agent_track: optional(describe(nullable(oneOf(AGENT_TRACKS)), 'Ścieżka: sales, marketing albo tech.')),
     agent_autonomy: optional(
          describe(nullable(oneOf(AGENT_AUTONOMY)), 'auto: agent robi sam; approval: agent przygotowuje, człowiek akceptuje; human: tylko człowiek.')
     ),
     agent_goal: optional(describe(nullable(str({ max: 2000 })), 'Cel z mierzalną metryką, np. "konwersja landingu z 1,2% na 2%".')),
     agent_context: optional(describe(nullable(str({ max: 10_000 })), 'Repozytoria, pliki, adresy URL i dane potrzebne do wykonania.')),
     definition_of_done: optional(describe(nullable(str({ max: 5000 })), 'Co musi istnieć, żeby zadanie było skończone, np. "PR z testami i podglądem na stage".')),
     estimate_hours: optional(describe(nullable(num({ min: 0.1, max: 999 })), 'Szacowany czas w godzinach.')),
     agent_output_url: optional(describe(nullable(str({ max: 2000 })), 'Link do wyniku: PR, szkic, dokument.')),
};

/** Column reference used by create and move. */
export const columnRefFields = {
     column_id: optional(describe(uuid(), 'Kolumna docelowa (id z get_board).')),
     column_title: optional(describe(str({ max: 200 }), 'Kolumna docelowa po nazwie, np. "Do akceptacji". Alternatywa dla column_id.')),
};

/** Boolean filter used by list_tasks. */
export const completedFilter = optional(describe(bool(), 'Filtr po ukończeniu.'));

/**
 * Picks the TaskInput subset from parsed arguments.
 *
 * @param args - Parsed tool arguments
 * @returns Task input (only fields that were provided)
 */
export function pickTaskInput(args: Record<string, unknown>): TaskInput {
     const out: Record<string, unknown> = {};
     for (const key of ['title', 'completed', ...Object.keys(taskFields)]) {
          if (args[key] !== undefined) out[key] = args[key];
     }
     return out as TaskInput;
}

/**
 * One-line summary of a task for list output.
 *
 * @param t - Task
 * @returns Summary line
 */
export function taskLine(t: TaskView): string {
     const meta = [t.board.title, t.column?.title, t.agent_track, t.agent_autonomy, t.priority, t.completed ? 'ukończone' : null].filter(Boolean).join(' · ');
     return `- ${t.key ? `${t.key} ` : ''}${t.title} [${meta}] (id: ${t.id}) ${t.url}`;
}

/** Level of detail of list_tasks items: `summary` for scanning boards, `full` for whole cards. */
export const TASK_LIST_FIELDS = ['summary', 'full'] as const;

/**
 * Short form of a task for scanning boards: identification and state only. Long text
 * (description, goal, context, definition of done) and the result link stay in get_task.
 * The board shows in the key prefix. Empty fields are left out; `id` stands in for a missing `key`,
 * `completed` appears only when true.
 */
export interface TaskSummary {
     key?: string;
     id?: string;
     title: string;
     column?: string;
     status?: string;
     /** Name of the assignee, or the e-mail when the account has no name. */
     assignee?: string;
     due_date?: string;
     agent_track?: AgentTrack;
     agent_autonomy?: AgentAutonomy;
     estimate_hours?: number;
     completed?: true;
}

/**
 * Drops the empty (null or undefined) fields of an object.
 *
 * @param fields - Every field of T, possibly empty
 * @returns T with only the fields that hold a value
 */
function dropEmpty<T extends object>(fields: { [K in Extract<keyof T, string>]: NonNullable<T[K]> | null | undefined }): T {
     return Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== null && v !== undefined)) as T;
}

/**
 * Shortens a task to its summary.
 *
 * @param t - Full task
 * @returns Summary without empty fields
 */
export function summarizeTask(t: TaskView): TaskSummary {
     return dropEmpty<TaskSummary>({
          key: t.key,
          id: t.key ? null : t.id,
          title: t.title,
          column: t.column?.title,
          status: t.status?.label,
          assignee: t.assignee ? t.assignee.name || t.assignee.email : null,
          due_date: t.due_date,
          agent_track: t.agent_track,
          agent_autonomy: t.agent_autonomy,
          estimate_hours: t.estimate_hours,
          completed: t.completed || null,
     });
}

/**
 * Multi-line description of one task.
 *
 * @param t - Task
 * @returns Task card as text
 */
export function taskCard(t: TaskView): string {
     const rows: Array<[string, string | number | null | undefined]> = [
          ['Link', t.url],
          ['Tablica', t.board.title],
          ['Kolumna', t.column?.title],
          ['Status', t.status?.label],
          ['Priorytet', t.priority],
          ['Przypisane', t.assignee ? t.assignee.name || t.assignee.email : null],
          ['Termin', t.due_date],
          ['Ścieżka', t.agent_track],
          ['Autonomia', t.agent_autonomy],
          ['Cel', t.agent_goal],
          ['Definicja ukończenia', t.definition_of_done],
          ['Szacunek (h)', t.estimate_hours],
          ['Wynik', t.agent_output_url],
          ['Kontekst', t.agent_context],
     ];
     const lines = rows.filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => `${k}: ${v}`);
     return [`${t.key ? `${t.key} ` : ''}${t.title} (id: ${t.id})${t.completed ? ' - ukończone' : ''}`, ...lines, t.description ? `\nOpis:\n${t.description}` : ''].join('\n').trim();
}

/** Reserved `query` prefix of list_tasks: `rejected:<ISO time>` works like `rejected_since`. */
export const REJECTED_QUERY_PREFIX = 'rejected:';

/**
 * Splits the reserved `rejected:<ISO time>` form out of the list_tasks `query`, so clients
 * with a cached tool schema (without `rejected_since`) can still ask for rejections.
 *
 * @param query - The `query` argument
 * @param rejectedSince - The `rejected_since` argument, which wins when both are given
 * @returns Title/key query and the rejection time (ISO), each possibly undefined
 * @throws McpToolError when the reserved form holds no valid time
 */
export function splitRejectedQuery(query: string | undefined, rejectedSince: string | undefined): { query?: string; rejectedSince?: string } {
     if (!query?.toLowerCase().startsWith(REJECTED_QUERY_PREFIX)) return { query, rejectedSince };
     const raw = query.slice(REJECTED_QUERY_PREFIX.length).trim();
     const time = Date.parse(raw);
     if (!/^\d{4}-\d{2}-\d{2}T/.test(raw) || Number.isNaN(time)) {
          throw new McpToolError('Po „rejected:” podaj czas ISO 8601, np. rejected:2026-12-04T10:00:00Z.');
     }
     return { rejectedSince: rejectedSince ?? new Date(time).toISOString() };
}
