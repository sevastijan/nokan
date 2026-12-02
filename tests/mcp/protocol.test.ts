/**
 * Tests of the MCP JSON-RPC dispatcher, argument schemas and defineTool.
 * Run: npm run test:mcp
 *
 * @module tests/mcp/protocol
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleMcpBody, negotiateVersion, type McpServerDef } from '../../src/app/lib/mcp/protocol';
import { defineTool, McpToolError, type AuditEntry, type McpContext } from '../../src/app/lib/mcp/tool';
import { ArgumentsError, nullable, num, oneOf, optional, parseArgs, str, toJsonSchema, uuid } from '../../src/app/lib/mcp/schema';
import type { NokanRepository } from '../../src/app/lib/mcp/repository';

/**
 * @returns Context with a recording audit writer
 */
function makeCtx(): { ctx: McpContext; audits: AuditEntry[] } {
     const audits: AuditEntry[] = [];
     const ctx: McpContext = {
          user: { id: 'u1', email: 'seb@example.com', name: 'Seb' },
          clientId: 'c1',
          requestId: 'r1',
          repo: {} as NokanRepository,
          audit: async (e) => {
               audits.push(e);
          },
          notify: async () => {},
     };
     return { ctx, audits };
}

const echo = defineTool({
     name: 'echo',
     title: 'Echo',
     description: 'Echoes text',
     kind: 'write',
     input: { text: str({ max: 10 }), times: optional(num({ min: 1, max: 3, int: true })) },
     run: async ({ text, times }) => ({ text: text.repeat(times ?? 1), data: { text } }),
});

const failing = defineTool({
     name: 'failing',
     title: 'Failing',
     description: 'Always fails',
     kind: 'read',
     input: {},
     run: async () => {
          throw new McpToolError('Nie ma takiego zadania.');
     },
});

const crashing = defineTool({
     name: 'crashing',
     title: 'Crashing',
     description: 'Throws an unexpected error',
     kind: 'read',
     input: {},
     run: async () => {
          throw new Error('db password=hunter2 exploded');
     },
});

const server: McpServerDef = { info: { name: 'test', version: '1.0.0' }, instructions: 'Be nice.', tools: [echo, failing, crashing] };

test('initialize negotiates version and returns instructions', async () => {
     const { ctx } = makeCtx();
     const out = await handleMcpBody({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }, server, ctx);
     assert.equal(out.status, 200);
     const result = (out.body as { result: Record<string, unknown> }).result;
     assert.equal(result.protocolVersion, '2025-06-18');
     assert.equal(result.instructions, 'Be nice.');
     assert.equal(negotiateVersion('1999-01-01'), '2025-11-25');
});

test('notifications get 202 with no body', async () => {
     const { ctx } = makeCtx();
     const out = await handleMcpBody({ jsonrpc: '2.0', method: 'notifications/initialized' }, server, ctx);
     assert.deepEqual(out, { status: 202, body: null });
});

test('tools/list publishes JSON Schema and annotations', async () => {
     const { ctx } = makeCtx();
     const out = await handleMcpBody({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, server, ctx);
     const tools = (out.body as { result: { tools: Array<Record<string, unknown>> } }).result.tools;
     const e = tools.find((t) => t.name === 'echo')!;
     assert.deepEqual((e.inputSchema as { required: string[] }).required, ['text']);
     assert.equal((e.annotations as { readOnlyHint: boolean }).readOnlyHint, false);
});

test('tools/call validates, runs and audits writes', async () => {
     const { ctx, audits } = makeCtx();
     const out = await handleMcpBody({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'echo', arguments: { text: ' hi ', times: 2 } } }, server, ctx);
     const result = (out.body as { result: { content: Array<{ text: string }>; isError?: boolean } }).result;
     assert.equal(result.content[0].text, 'hihi');
     assert.equal(result.isError, undefined);
     assert.equal(audits.length, 1);
     assert.equal(audits[0].outcome, 'ok');
});

test('invalid arguments return an error result listing problems', async () => {
     const { ctx, audits } = makeCtx();
     const out = await handleMcpBody({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'echo', arguments: { times: 9, extra: 1 } } }, server, ctx);
     const result = (out.body as { result: { content: Array<{ text: string }>; isError: boolean } }).result;
     assert.equal(result.isError, true);
     assert.match(result.content[0].text, /text: pole wymagane/);
     assert.match(result.content[0].text, /times: maksimum 3/);
     assert.match(result.content[0].text, /extra: nieznane pole/);
     assert.equal(audits[0].outcome, 'error');
});

test('McpToolError is shown verbatim; unexpected errors are hidden', async () => {
     const { ctx } = makeCtx();
     const known = await handleMcpBody({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'failing' } }, server, ctx);
     assert.equal((known.body as { result: { content: Array<{ text: string }> } }).result.content[0].text, 'Nie ma takiego zadania.');
     const hidden = await handleMcpBody({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'crashing' } }, server, ctx);
     const text = (hidden.body as { result: { content: Array<{ text: string }> } }).result.content[0].text;
     assert.ok(!text.includes('hunter2'));
     assert.match(text, /requestId: r1/);
});

test('unknown method and unknown tool are JSON-RPC errors; batches work', async () => {
     const { ctx } = makeCtx();
     const out = await handleMcpBody(
          [
               { jsonrpc: '2.0', id: 7, method: 'resources/list' },
               { jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'nope' } },
               { jsonrpc: '2.0', method: 'notifications/cancelled' },
               { jsonrpc: '2.0', id: 9, method: 'ping' },
          ],
          server,
          ctx
     );
     const responses = out.body as Array<{ id: number; error?: { code: number }; result?: unknown }>;
     assert.equal(responses.length, 3);
     assert.equal(responses[0].error?.code, -32601);
     assert.equal(responses[1].error?.code, -32602);
     assert.deepEqual(responses[2].result, {});
});

test('invalid JSON-RPC envelope is rejected', async () => {
     const { ctx } = makeCtx();
     const out = await handleMcpBody({ id: 1, method: 'ping' }, server, ctx);
     assert.equal((out.body as { error: { code: number } }).error.code, -32600);
});

test('schema: nullable, enum, uuid and JSON Schema output', () => {
     const shape = { a: optional(nullable(str())), b: oneOf(['x', 'y'] as const), c: uuid() };
     const parsed = parseArgs(shape, { a: null, b: 'x', c: 'AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE' });
     assert.deepEqual(parsed, { a: null, b: 'x', c: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' });
     assert.throws(() => parseArgs(shape, { b: 'z', c: 'nope' }), ArgumentsError);
     const schema = toJsonSchema(shape) as { properties: Record<string, { type: unknown }>; required: string[] };
     assert.deepEqual(schema.properties.a.type, ['string', 'null']);
     assert.deepEqual(schema.required, ['b', 'c']);
});
