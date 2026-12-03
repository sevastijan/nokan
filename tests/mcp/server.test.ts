/**
 * Tests for the server instructions sent in `initialize`.
 *
 * @module tests/mcp/server
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SERVER_INSTRUCTIONS } from '../../src/app/lib/mcp/server';

test('instructions tell agents to map roles to the board columns', () => {
     assert.match(SERVER_INSTRUCTIONS, /Mapowanie kolumn/);
     assert.match(SERVER_INSTRUCTIONS, /get_board/);
     for (const name of ['To Do', 'In Progress', 'QA', 'Ready for testing', 'Done']) assert.ok(SERVER_INSTRUCTIONS.includes(name), `missing ${name}`);
});

test('instructions cover boards without an acceptance column', () => {
     assert.match(SERVER_INSTRUCTIONS, /nie ma kolumny akceptacji/);
     assert.match(SERVER_INSTRUCTIONS, /agent_output_url/);
     assert.match(SERVER_INSTRUCTIONS, /"Do akceptacji:"/);
});
