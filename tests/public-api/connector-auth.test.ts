/**
 * Tests of OAuth connector tokens on the public tickets API.
 * Run: npm run test:public-api
 *
 * @module tests/public-api/connector-auth
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectorContext, isOAuthAccessToken } from '../../src/app/lib/public-api/connector-auth';

const token = { userId: 'u1', clientId: 'c1', tokenId: 't1', scope: 'nokan:tickets', boardId: 'b1' };
const allow = async () => true;
const deny = async () => false;

test('OAuth access tokens are told apart from board tokens', () => {
     assert.ok(isOAuthAccessToken('nmcp_at_abc'));
     assert.ok(!isOAuthAccessToken('nkn_live_abc_1234'));
     assert.ok(!isOAuthAccessToken('nmcp_rt_abc'));
});

test('a tickets token gets read and write on its own board, never delete', async () => {
     const r = await connectorContext(token, allow);
     assert.ok(r.ok);
     assert.equal(r.context.boardId, 'b1');
     assert.deepEqual(r.context.permissions, { read: true, write: true, delete: false });
});

test('unknown, MCP-scoped and boardless tokens are rejected', async () => {
     assert.equal((await connectorContext(null, allow)).ok, false);
     assert.equal((await connectorContext({ ...token, scope: 'nokan:mcp' }, allow)).ok, false);
     assert.equal((await connectorContext({ ...token, boardId: null }, allow)).ok, false);
});

test('the token stops working when the granting user loses board access', async () => {
     assert.equal((await connectorContext(token, deny)).ok, false);
});
