/**
 * CRM tools in the tool registry (NG-104) and the list/object argument fields
 * they need.
 *
 * @module tests/mcp/crm-tools
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NOKAN_MCP_SERVER, SERVER_INSTRUCTIONS } from '../../src/app/lib/mcp/server';
import { handleMcpBody } from '../../src/app/lib/mcp/protocol';
import { ArgumentsError, list, obj, optional, parseArgs, str, toJsonSchema } from '../../src/app/lib/mcp/schema';
import type { McpContext } from '../../src/app/lib/mcp/tool';

test('tools/list returns find_crm_companies (read) and upsert_crm_company (write)', async () => {
     const res: any = await handleMcpBody({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, NOKAN_MCP_SERVER, {} as McpContext);
     const tools = new Map<string, any>(res.body.result.tools.map((t: any) => [t.name, t]));
     assert.equal(tools.get('find_crm_companies').annotations.readOnlyHint, true);
     const upsert = tools.get('upsert_crm_company');
     assert.equal(upsert.annotations.readOnlyHint, false);
     assert.deepEqual(upsert.inputSchema.required, ['nip', 'name']);
     assert.equal(upsert.inputSchema.properties.contacts.type, 'array');
     assert.equal(upsert.inputSchema.properties.contacts.items.type, 'object');
     assert.equal(upsert.inputSchema.properties.contacts.items.additionalProperties, false);
     assert.ok(!('deal' in upsert.inputSchema.properties));
});

test('instructions tell agents how to save companies to the CRM', () => {
     assert.match(SERVER_INSTRUCTIONS, /upsert_crm_company/);
     assert.match(SERVER_INSTRUCTIONS, /find_crm_companies/);
});

test('list and obj fields: schema, parsed values and the path of each problem', () => {
     const shape = { people: optional(list(obj({ name: str({ max: 5 }), nick: optional(str()) }), { max: 2 })) };
     assert.deepEqual(toJsonSchema(shape).properties, {
          people: {
               type: 'array',
               maxItems: 2,
               items: { type: 'object', properties: { name: { type: 'string', minLength: 1, maxLength: 5 }, nick: { type: 'string', minLength: 1, maxLength: 10000 } }, required: ['name'], additionalProperties: false },
          },
     });
     assert.deepEqual(parseArgs(shape, { people: [{ name: ' Ala ' }] }), { people: [{ name: 'Ala' }] });
     assert.deepEqual(parseArgs(shape, {}), {});
     assert.throws(() => parseArgs(shape, { people: 'x' }), /people: oczekiwano listy/);
     assert.throws(() => parseArgs(shape, { people: [{ name: 'a' }, { name: 'b' }, { name: 'c' }] }), /people: maksimum 2/);
     assert.throws(
          () => parseArgs(shape, { people: [{ name: 'Ala' }, { name: 'za długie', extra: 1 }] }),
          (err: unknown) => err instanceof ArgumentsError && /people\[1\]\.extra: nieznane pole/.test(err.message) && /people\[1\]\.name: maksimum 5 znaków/.test(err.message),
     );
});
