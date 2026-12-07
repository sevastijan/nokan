/**
 * Weekly report of failed MCP tool calls, built from `mcp_audit_log`.
 *
 * The audit log stores every failed call (reads and writes) and every
 * successful write. The report groups the failures by tool, by board and by
 * message pattern, so the most common mistake of the agents stands out.
 *
 * @module server/reports/mcp-errors
 */

import type { Db } from '@/server/db/client';

/** Days covered when no period is given. */
export const DEFAULT_REPORT_DAYS = 7;

/** Write tools tracked by the agents' goal (0 errors a week). */
export const KEY_WRITE_TOOLS = ['move_task', 'create_task'] as const;

/** One failed call with the board it targeted. */
export interface McpErrorRow {
     /** ISO time of the call. */
     at: string;
     tool: string;
     board_id: string | null;
     board_title: string | null;
     client_id: string | null;
     message: string | null;
}

/** Calls of one tool in the period. */
export interface McpToolTotals {
     tool: string;
     errors: number;
     /** Successful writes (successful reads are not audited). */
     ok_writes: number;
}

/** Input of the report: raw rows from the database. */
export interface McpErrorData {
     /** ISO start of the period. */
     from: string;
     /** ISO end of the period. */
     to: string;
     errors: McpErrorRow[];
     totals: McpToolTotals[];
}

/** Failures sharing one message pattern. */
export interface McpErrorPattern {
     pattern: string;
     count: number;
     tools: string[];
     boards: string[];
     /** One full message, as logged. */
     example: string;
     last_at: string;
}

/** Aggregated report. */
export interface McpErrorReport {
     from: string;
     to: string;
     total_errors: number;
     total_ok_writes: number;
     by_tool: Array<McpToolTotals & { error_rate: number | null }>;
     by_board: Array<{ board: string; errors: number }>;
     patterns: McpErrorPattern[];
     /** Errors of move_task and create_task (the goal metric). */
     key_write_errors: number;
}

/** Label for failures whose target board could not be found. */
export const NO_BOARD = '(bez tablicy)';

const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const TASK_KEY_RE = /\b[A-Z]{1,5}-\d+\b/g;
const QUOTED_RE = /("[^"]*"|„[^”]*”|'[^']*')/g;
const DATE_RE = /\b\d{4}-\d{2}-\d{2}(T[\d:.]+Z?)?\b/g;
const NUMBER_RE = /\b\d+\b/g;
const AVAILABLE_LIST_RE = /(Dostępne:)[^\n]*/g;

/**
 * Reduces a message to a pattern: ids, task keys, quoted values, dates,
 * numbers and lists of available values become placeholders, so the same mistake on different tasks groups
 * together.
 *
 * @param message - Logged message
 * @returns Pattern, at most 200 characters
 */
export function messagePattern(message: string | null): string {
     if (!message) return '(brak treści)';
     return message
          .replace(AVAILABLE_LIST_RE, '$1 …')
          .replace(UUID_RE, '<id>')
          .replace(DATE_RE, '<data>')
          .replace(QUOTED_RE, '"…"')
          .replace(TASK_KEY_RE, '<klucz>')
          .replace(NUMBER_RE, '<n>')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 200);
}

/**
 * Error share of a tool, when it is meaningful: only writes have a known
 * number of successful calls.
 *
 * @param t - Tool totals
 * @returns Share 0-1, or null when the tool had no successful writes
 */
function errorRate(t: McpToolTotals): number | null {
     return t.ok_writes > 0 ? t.errors / (t.errors + t.ok_writes) : null;
}

/**
 * Sorts count entries: most frequent first, then by name.
 *
 * @param map - Counts by name
 * @returns Entries
 */
function rank(map: Map<string, number>): Array<[string, number]> {
     return [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/**
 * Aggregates raw rows into the report.
 *
 * @param data - Rows of the period
 * @returns Report
 */
export function buildMcpErrorReport(data: McpErrorData): McpErrorReport {
     const boards = new Map<string, number>();
     const patterns = new Map<string, McpErrorPattern>();
     for (const row of data.errors) {
          const board = row.board_title ?? NO_BOARD;
          boards.set(board, (boards.get(board) ?? 0) + 1);
          const key = `${row.tool}\u0000${messagePattern(row.message)}`;
          const p = patterns.get(key) ?? { pattern: messagePattern(row.message), count: 0, tools: [], boards: [], example: row.message ?? '', last_at: row.at };
          p.count += 1;
          if (!p.tools.includes(row.tool)) p.tools.push(row.tool);
          if (!p.boards.includes(board)) p.boards.push(board);
          if (row.at > p.last_at) {
               p.last_at = row.at;
               p.example = row.message ?? '';
          }
          patterns.set(key, p);
     }
     const byTool = data.totals
          .filter((t) => t.errors > 0 || t.ok_writes > 0)
          .map((t) => ({ ...t, error_rate: errorRate(t) }))
          .sort((a, b) => b.errors - a.errors || a.tool.localeCompare(b.tool));
     return {
          from: data.from,
          to: data.to,
          total_errors: data.errors.length,
          total_ok_writes: data.totals.reduce((sum, t) => sum + t.ok_writes, 0),
          by_tool: byTool,
          by_board: rank(boards).map(([board, errors]) => ({ board, errors })),
          patterns: [...patterns.values()].sort((a, b) => b.count - a.count || b.last_at.localeCompare(a.last_at)),
          key_write_errors: data.errors.filter((r) => (KEY_WRITE_TOOLS as readonly string[]).includes(r.tool)).length,
     };
}

/**
 * Escapes a value for a markdown table cell.
 *
 * @param value - Cell text
 * @returns Safe cell text
 */
function cell(value: string): string {
     return value.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
}

/**
 * Formats a share as a Polish percentage.
 *
 * @param rate - Share 0-1 or null
 * @returns "12,5%" or "-"
 */
function percent(rate: number | null): string {
     return rate === null ? '-' : `${(rate * 100).toFixed(1).replace('.', ',')}%`;
}

/**
 * Renders the report as markdown (Polish, for a Nokan doc page or comment).
 *
 * @param report - Aggregated report
 * @param opts - Pattern rows to show (default 10)
 * @returns Markdown
 */
export function renderMcpErrorReportMarkdown(report: McpErrorReport, opts: { topPatterns?: number } = {}): string {
     const period = `${report.from.slice(0, 10)} - ${report.to.slice(0, 10)}`;
     const lines: string[] = [
          `## Błędy MCP Nokana, ${period}`,
          '',
          `- Nieudane wywołania: **${report.total_errors}**`,
          `- Udane zapisy: ${report.total_ok_writes}`,
          `- Błędy ${KEY_WRITE_TOOLS.join('/')} (cel: 0 tygodniowo): **${report.key_write_errors}**`,
     ];
     if (report.total_errors === 0) {
          lines.push('', 'Brak nieudanych wywołań w tym okresie.');
          return lines.join('\n');
     }
     lines.push('', '### Narzędzia', '', '| Narzędzie | Błędy | Udane zapisy | Odsetek błędów |', '|---|---|---|---|');
     for (const t of report.by_tool) lines.push(`| ${cell(t.tool)} | ${t.errors} | ${t.ok_writes} | ${percent(t.error_rate)} |`);
     lines.push('', '### Tablice', '', '| Tablica | Błędy |', '|---|---|');
     for (const b of report.by_board) lines.push(`| ${cell(b.board)} | ${b.errors} |`);
     const top = report.patterns.slice(0, opts.topPatterns ?? 10);
     lines.push('', '### Najczęstsze błędy', '', '| # | Narzędzie | Liczba | Wzorzec | Tablice |', '|---|---|---|---|---|');
     top.forEach((p, i) => lines.push(`| ${i + 1} | ${cell(p.tools.join(', '))} | ${p.count} | ${cell(p.pattern)} | ${cell(p.boards.join(', '))} |`));
     const first = report.patterns[0];
     lines.push('', `Przykład najczęstszego błędu (${first.last_at.slice(0, 16).replace('T', ' ')} UTC): ${cell(first.example)}`);
     return lines.join('\n');
}

/**
 * SQL of the failed calls of the period, with the target board resolved from
 * `board_id`, `task_id` (UUID or key such as NG-12) or `page_id`/`parent_id`.
 * Parameters: $1 days, $2 user id or NULL for everyone.
 */
export const MCP_ERRORS_SQL = `
SELECT to_char(l.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS at,
       l.tool, l.client_id, l.message,
       COALESCE(bb.id, tb.id, pb.id)::text AS board_id,
       COALESCE(bb.title, tb.title, pb.title) AS board_title
FROM mcp_audit_log l
LEFT JOIN boards bb ON bb.id::text = l.args->>'board_id'
LEFT JOIN LATERAL (
     SELECT b.id, b.title FROM tasks t JOIN boards b ON b.id = t.board_id
     WHERE t.id::text = l.args->>'task_id' OR upper(l.args->>'task_id') = b.key || '-' || t.number
     LIMIT 1
) tb ON true
LEFT JOIN LATERAL (
     SELECT b.id, b.title FROM wiki_pages p JOIN boards b ON b.id = p.board_id
     WHERE p.id::text = COALESCE(l.args->>'page_id', l.args->>'parent_id')
     LIMIT 1
) pb ON true
WHERE l.outcome = 'error' AND l.created_at >= now() - make_interval(days => $1::int)
  AND ($2::uuid IS NULL OR l.user_id = $2::uuid)
ORDER BY l.created_at`;

/** SQL of per-tool totals of the period. Parameters as in {@link MCP_ERRORS_SQL}. */
export const MCP_TOTALS_SQL = `
SELECT tool,
       count(*) FILTER (WHERE outcome = 'error')::int AS errors,
       count(*) FILTER (WHERE outcome = 'ok')::int AS ok_writes
FROM mcp_audit_log
WHERE created_at >= now() - make_interval(days => $1::int)
  AND ($2::uuid IS NULL OR user_id = $2::uuid)
GROUP BY tool`;

/**
 * One psql statement returning the whole period as a single JSON document in
 * the {@link McpErrorData} shape, for running on the server with psql only
 * (read-only transaction).
 *
 * @param days - Days covered
 * @returns SQL text with the parameters inlined
 */
export function mcpErrorDataPsql(days: number): string {
     const d = String(Math.trunc(days));
     const inline = (sql: string) => sql.replace(/\$1::int/g, `${d}::int`).replace(/\$2::uuid/g, 'NULL::uuid');
     return [
          'BEGIN READ ONLY;',
          `SELECT json_build_object(`,
          `  'from', to_char((now() - make_interval(days => ${d}::int)) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),`,
          `  'to', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),`,
          `  'errors', COALESCE((SELECT json_agg(e) FROM (${inline(MCP_ERRORS_SQL)}) e), '[]'::json),`,
          `  'totals', COALESCE((SELECT json_agg(t) FROM (${inline(MCP_TOTALS_SQL)}) t), '[]'::json)`,
          `);`,
          'ROLLBACK;',
     ].join('\n');
}

/**
 * Reads the period from the database (SELECT only).
 *
 * @param db - Prisma client
 * @param opts - Days covered and, to limit the report to one account, its user id
 * @returns Raw rows
 */
export async function fetchMcpErrorData(db: Db, opts: { days?: number; userId?: string | null } = {}): Promise<McpErrorData> {
     const days = Math.trunc(opts.days ?? DEFAULT_REPORT_DAYS);
     const userId = opts.userId ?? null;
     const to = new Date();
     const from = new Date(to.getTime() - days * 86_400_000);
     const [errors, totals] = await Promise.all([
          db.$queryRawUnsafe<McpErrorRow[]>(MCP_ERRORS_SQL, days, userId),
          db.$queryRawUnsafe<McpToolTotals[]>(MCP_TOTALS_SQL, days, userId),
     ]);
     return { from: from.toISOString(), to: to.toISOString(), errors, totals };
}
