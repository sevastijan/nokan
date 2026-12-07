/**
 * Report tools: weekly report of the caller's failed MCP calls.
 *
 * @module lib/mcp/tools/reports
 */

import { DEFAULT_REPORT_DAYS, buildMcpErrorReport, renderMcpErrorReportMarkdown } from '@/server/reports/mcp-errors';
import { describe, num, optional } from '../schema';
import { defineTool } from '../tool';

/** Report of failed MCP calls made by this account. */
export const mcpErrorReport = defineTool({
     name: 'mcp_error_report',
     title: 'Raport błędów MCP',
     description:
          'Raport nieudanych wywołań MCP tego konta z ostatnich dni (domyślnie 7): liczby według narzędzia i tablicy oraz najczęstsze wzorce błędów, w markdownie gotowym do create_doc lub add_comment. Tylko odczyt.',
     kind: 'read',
     input: {
          days: optional(describe(num({ min: 1, max: 31, int: true }), `Liczba dni wstecz (domyślnie ${DEFAULT_REPORT_DAYS}).`)),
     },
     run: async ({ days }, ctx) => {
          const report = buildMcpErrorReport(await ctx.repo.mcpErrorData(days ?? DEFAULT_REPORT_DAYS));
          return { text: renderMcpErrorReportMarkdown(report), data: { report } };
     },
});
