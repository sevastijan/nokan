/**
 * Weekly MCP error report: grouping and markdown, without a database.
 * Run: npm run test:mcp
 *
 * @module tests/mcp/mcp-error-report
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMcpErrorReport, messagePattern, renderMcpErrorReportMarkdown, type McpErrorData } from '../../src/server/reports/mcp-errors';
import { ALL_TOOLS, SERVER_INSTRUCTIONS } from '../../src/app/lib/mcp/server';

const DATA: McpErrorData = {
     from: '2026-11-30T12:00:00Z',
     to: '2026-12-07T12:00:00Z',
     errors: [
          { at: '2026-12-01T10:00:00Z', tool: 'move_task', board_id: 'b1', board_title: 'FrostBase', client_id: 'c', message: 'Brak kolumny "QA". Dostępne: Backlog, Done' },
          { at: '2026-12-02T10:00:00Z', tool: 'move_task', board_id: 'b2', board_title: 'Nokan | Growth', client_id: 'c', message: 'Brak kolumny "Review". Dostępne: To Do, Done' },
          { at: '2026-12-03T10:00:00Z', tool: 'get_task', board_id: null, board_title: null, client_id: 'c', message: 'Nie znaleziono zadania NG-12 (3f1c1d7e-1111-4222-8333-444455556666)' },
     ],
     totals: [
          { tool: 'move_task', errors: 2, ok_writes: 18 },
          { tool: 'get_task', errors: 1, ok_writes: 0 },
          { tool: 'list_boards', errors: 0, ok_writes: 0 },
     ],
};

test('message patterns hide ids, keys, quoted values and numbers', () => {
     assert.equal(messagePattern('Brak kolumny "QA". Dostępne: Backlog'), 'Brak kolumny "…". Dostępne: …');
     assert.equal(messagePattern('Brak kolumny „QA”. Dostępne: To Do, Done.'), 'Brak kolumny "…". Dostępne: …');
     assert.equal(messagePattern('Nie znaleziono zadania NG-12 (3f1c1d7e-1111-4222-8333-444455556666)'), 'Nie znaleziono zadania <klucz> (<id>)');
     assert.equal(messagePattern('termin 2026-12-11, maksimum 999'), 'termin <data>, maksimum <n>');
     assert.equal(messagePattern(null), '(brak treści)');
});

test('report groups by tool, board and pattern with the goal metric', () => {
     const r = buildMcpErrorReport(DATA);
     assert.equal(r.total_errors, 3);
     assert.equal(r.key_write_errors, 2);
     assert.deepEqual(r.by_tool.map((t) => [t.tool, t.error_rate]), [['move_task', 0.1], ['get_task', null]]);
     assert.equal(r.patterns[0].count, 2);
     assert.deepEqual(r.patterns[0].boards, ['FrostBase', 'Nokan | Growth']);
     assert.match(r.patterns[0].example, /Review/);
});

test('markdown has the summary, escaped tables and the top example', () => {
     const md = renderMcpErrorReportMarkdown(buildMcpErrorReport(DATA));
     assert.match(md, /## Błędy MCP Nokana, 2026-11-30 - 2026-12-07/);
     assert.match(md, /\| move_task \| 2 \| 18 \| 10,0% \|/);
     assert.match(md, /Nokan \\\| Growth/);
     assert.match(md, /Przykład najczęstszego błędu \(2026-12-02 10:00 UTC\)/);
     assert.match(renderMcpErrorReportMarkdown(buildMcpErrorReport({ ...DATA, errors: [], totals: [] })), /Brak nieudanych wywołań/);
});

test('mcp_error_report is a registered read tool mentioned in the instructions', () => {
     const tool = ALL_TOOLS.find((t) => t.name === 'mcp_error_report');
     assert.ok(tool);
     assert.equal(tool.kind, 'read');
     assert.match(SERVER_INSTRUCTIONS, /mcp_error_report/);
});
