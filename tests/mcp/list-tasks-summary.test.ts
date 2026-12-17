/**
 * Summary mode of list_tasks (`fields: "summary"`): short cards without long text (NG-100).
 * Run: npm run test:mcp
 *
 * @module tests/mcp/list-tasks-summary
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_TOOLS, SERVER_INSTRUCTIONS } from '../../src/app/lib/mcp/server';
import type { TaskFilters, TaskRejection, TaskView } from '../../src/app/lib/mcp/repository';
import type { CallToolResult, McpContext } from '../../src/app/lib/mcp/tool';

/** Size budget of a summary answer for a full page of 50 cards (the goal of NG-100). */
const BUDGET_BYTES = 15_000;

/**
 * Builds a task shaped and sized like the cards of a real product board (about 1.5 KB each).
 *
 * @param n - Task number within the board
 * @param over - Fields to override
 * @returns Full task view
 */
function task(n: number, over: Partial<TaskView> = {}): TaskView {
     return {
          id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
          key: `ZON-${n}`,
          url: `https://nokan.example/t/ZON-${n}`,
          title: `[Z5-${n}] Blokada po powtarzających się zadziałaniach ochrony nawiewu w chłodzeniu`,
          description: `Opis zadania ${n}. `.repeat(20),
          board: { id: '236284e7-6a21-4d50-a3ff-5444b9458869', title: 'zonvent' },
          column: { id: '18c8b9b3-2d52-43ca-8757-3d7abdbad5aa', title: 'Do zrobienia' },
          status: { id: '02227727-c18e-449a-ab15-088a4ea41fef', label: 'W trakcie' },
          priority: 'Normal',
          assignee: { id: '65e97890-4102-48a9-9eab-261ad421b204', name: 'Jan Kowalski', email: 'jan@example.com' },
          completed: false,
          due_date: '2026-12-17',
          parent_id: null,
          agent_track: 'tech',
          agent_autonomy: 'auto',
          agent_goal: `Cel zadania ${n} z mierzalną metryką. `.repeat(4),
          agent_context: `Repozytorium i pliki zadania ${n}. `.repeat(4),
          definition_of_done: `Definicja ukończenia zadania ${n}. `.repeat(4),
          estimate_hours: 2,
          agent_output_url: `https://github.com/example/zonvent/pull/${n}`,
          created_at: '2026-11-08T19:18:18.470Z',
          updated_at: '2026-12-09T07:10:50.772Z',
          ...over,
     };
}

/**
 * Calls list_tasks against a repository stub that returns the given tasks.
 *
 * @param tasks - What the repository returns
 * @param args - Tool arguments
 * @returns The MCP result and the filters the repository received
 */
async function callListTasks(
     tasks: Array<TaskView & { rejection?: TaskRejection | null }>,
     args: Record<string, unknown>
): Promise<{ result: CallToolResult; filters: TaskFilters[] }> {
     const filters: TaskFilters[] = [];
     const repo = {
          listTasks: async (f: TaskFilters) => {
               filters.push(f);
               return tasks;
          },
     };
     const ctx = {
          user: { id: 'u1', email: 'jan@example.com', name: 'Jan Kowalski' },
          clientId: 'test',
          requestId: 'req-1',
          repo,
          audit: async () => {},
          notify: async () => {},
     } as unknown as McpContext;
     const tool = ALL_TOOLS.find((t) => t.name === 'list_tasks');
     assert.ok(tool, 'list_tasks is registered');
     return { result: await tool.execute(args, ctx), filters };
}

/**
 * @param result - MCP result of list_tasks
 * @returns The `items` of its structured content
 */
function itemsOf(result: CallToolResult): Array<Record<string, unknown>> {
     return (result.structuredContent as { items: Array<Record<string, unknown>> }).items;
}

/**
 * @param result - MCP result
 * @returns UTF-8 size of the whole result as sent to the client
 */
function sizeOf(result: CallToolResult): number {
     return Buffer.byteLength(JSON.stringify(result), 'utf8');
}

test('list_tasks declares the optional fields argument with summary and full', () => {
     const tool = ALL_TOOLS.find((t) => t.name === 'list_tasks');
     const schema = tool?.inputSchema as { properties: Record<string, { enum?: string[]; description?: string }>; required?: string[] };
     assert.deepEqual(schema.properties.fields?.enum, ['summary', 'full']);
     assert.ok(!(schema.required ?? []).includes('fields'));
     assert.match(schema.properties.fields?.description ?? '', /summary/);
});

test('summary cards keep the state of a task and drop its long text', async () => {
     const { result } = await callListTasks([task(95)], { fields: 'summary' });
     assert.equal(result.isError, undefined);
     assert.deepEqual(itemsOf(result), [
          {
               key: 'ZON-95',
               title: '[Z5-95] Blokada po powtarzających się zadziałaniach ochrony nawiewu w chłodzeniu',
               column: 'Do zrobienia',
               status: 'W trakcie',
               assignee: 'Jan Kowalski',
               due_date: '2026-12-17',
               agent_track: 'tech',
               agent_autonomy: 'auto',
               estimate_hours: 2,
          },
     ]);
     assert.match(result.content[0].text, /^1 zadań \(tryb skrócony.*\): ZON-95$/);
     for (const long of ['Opis zadania', 'Cel zadania', 'Repozytorium i pliki', 'Definicja ukończenia']) {
          assert.ok(!JSON.stringify(result).includes(long), `summary leaks "${long}"`);
     }
});

test('summary leaves out empty fields, marks completed tasks and falls back to id and e-mail', async () => {
     const bare = task(7, {
          key: null,
          column: null,
          status: null,
          priority: null,
          assignee: { id: 'a1', name: null, email: 'ola@example.com' },
          completed: true,
          due_date: null,
          agent_track: null,
          agent_autonomy: null,
          estimate_hours: null,
     });
     const { result } = await callListTasks([bare], { fields: 'summary' });
     assert.deepEqual(itemsOf(result), [{ id: bare.id, title: bare.title, assignee: 'ola@example.com', completed: true }]);
     assert.ok(result.content[0].text.includes(bare.id), 'a task without a key is listed by id');
});

test('summary keeps the rejection of a rejected task', async () => {
     const rejection: TaskRejection = { at: '2026-12-16T10:00:00.000Z', by: 'Jan Kowalski', comment: 'Za mały nagłówek' };
     const { result, filters } = await callListTasks([{ ...task(3), rejection }], { fields: 'summary', rejected_since: '2026-12-16T00:00:00Z' });
     assert.deepEqual(itemsOf(result)[0].rejection, rejection);
     assert.ok(filters[0].rejectedSince, 'filters still reach the repository');
});

test('summary keeps a null rejection and answers an empty list like the full mode', async () => {
     const withNull = await callListTasks([{ ...task(4), rejection: null }], { fields: 'summary', rejected_since: '2026-12-16T00:00:00Z' });
     assert.equal(itemsOf(withNull.result)[0].rejection, null);
     const empty = await callListTasks([], { fields: 'summary' });
     assert.deepEqual(empty.result, (await callListTasks([], {})).result);
     assert.deepEqual(itemsOf(empty.result), []);
});

test('a full page of 50 real-sized cards fits the budget in summary mode', async () => {
     const tasks = Array.from({ length: 50 }, (_, i) => task(i + 1));
     const full = await callListTasks(tasks, {});
     const summary = await callListTasks(tasks, { fields: 'summary' });
     assert.ok(sizeOf(full.result) > 60_000, `fixture should be as heavy as the real boards, got ${sizeOf(full.result)}`);
     assert.equal(itemsOf(summary.result).length, 50);
     assert.ok(sizeOf(summary.result) < BUDGET_BYTES, `summary answer is ${sizeOf(summary.result)} B, budget ${BUDGET_BYTES} B`);
});

test('without fields, and with fields "full", the answer is the full card as before', async () => {
     const tasks = [task(1), task(2)];
     const byDefault = await callListTasks(tasks, {});
     const full = await callListTasks(tasks, { fields: 'full' });
     assert.deepEqual(itemsOf(byDefault.result), tasks);
     assert.deepEqual(full.result, byDefault.result);
     assert.match(byDefault.result.content[0].text, /\(id: 00000000-0000-4000-8000-000000000001\) https:\/\/nokan\.example\/t\/ZON-1/);
     assert.deepEqual(byDefault.filters, full.filters);
});

test('an unknown fields value is rejected', async () => {
     const { result, filters } = await callListTasks([task(1)], { fields: 'tiny' });
     assert.equal(result.isError, true);
     assert.equal(filters.length, 0);
});

test('server instructions tell agents to use the summary mode for scanning boards', () => {
     assert.match(SERVER_INSTRUCTIONS, /fields: "summary"/);
     assert.match(SERVER_INSTRUCTIONS, /get_task/);
});
