/**
 * Weekly MCP error report from `mcp_audit_log` (read-only).
 *
 * Usage:
 *   DATABASE_URL=... npx tsx scripts/mcp-error-report.ts [--days 7] [--json]
 *       Reads the database and prints the report as markdown (or raw JSON).
 *   npx tsx scripts/mcp-error-report.ts --print-sql [--days 7]
 *       Prints one psql statement that returns the period as JSON, for servers
 *       where only psql is at hand (e.g. `docker exec -i nokan-db psql -At`).
 *   npx tsx scripts/mcp-error-report.ts --input data.json
 *       Renders the report from that JSON.
 *
 * @module scripts/mcp-error-report
 */

import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import {
     DEFAULT_REPORT_DAYS,
     buildMcpErrorReport,
     mcpErrorDataPsql,
     renderMcpErrorReportMarkdown,
     type McpErrorData,
} from '../src/server/reports/mcp-errors';

/**
 * Entry point.
 *
 * @returns Promise resolved when the report is printed
 */
async function main(): Promise<void> {
     const { values } = parseArgs({
          options: {
               days: { type: 'string', default: String(DEFAULT_REPORT_DAYS) },
               json: { type: 'boolean', default: false },
               'print-sql': { type: 'boolean', default: false },
               input: { type: 'string' },
          },
     });
     const days = Number(values.days);
     if (!Number.isInteger(days) || days < 1 || days > 365) throw new Error('--days: liczba całkowita 1-365');
     if (values['print-sql']) {
          process.stdout.write(`${mcpErrorDataPsql(days)}\n`);
          return;
     }
     let data: McpErrorData;
     if (values.input) {
          data = JSON.parse(readFileSync(values.input, 'utf8')) as McpErrorData;
     } else {
          const { getDb, closeDb } = await import('../src/server/db/client');
          const { fetchMcpErrorData } = await import('../src/server/reports/mcp-errors');
          try {
               data = await fetchMcpErrorData(getDb(), { days });
          } finally {
               await closeDb();
          }
     }
     process.stdout.write(values.json ? `${JSON.stringify(buildMcpErrorReport(data), null, 2)}\n` : `${renderMcpErrorReportMarkdown(buildMcpErrorReport(data))}\n`);
}

main().catch((err: unknown) => {
     console.error(err instanceof Error ? err.message : err);
     process.exit(1);
});
