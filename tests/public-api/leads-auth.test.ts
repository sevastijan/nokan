/**
 * Tests of the authentication of POST /api/crm/leads (API key or OAuth scope nokan:leads).
 * Run: npm run test:public-api
 *
 * @module tests/public-api/leads-auth
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authorizeLeadIntake, type LeadsAuthDeps } from '../../src/app/lib/public-api/leads-auth';

const leadsToken = { userId: 'owner', clientId: 'c1', tokenId: 't1', scope: 'nokan:leads', boardId: null };

const deps = (over: Partial<LeadsAuthDeps> = {}): LeadsAuthDeps => ({
     isValidApiKey: async (key) => key === 'good-key',
     resolveAccessToken: async (token) => (token === 'nmcp_at_leads' ? leadsToken : token === 'nmcp_at_tickets' ? { ...leadsToken, scope: 'nokan:tickets', boardId: 'b1' } : null),
     isOwner: async (userId) => userId === 'owner',
     ...over,
});

test('a valid API key still works', async () => {
     assert.deepEqual(await authorizeLeadIntake({ apiKey: 'good-key', authorization: null }, deps()), { ok: true, via: 'api_key' });
     assert.equal((await authorizeLeadIntake({ apiKey: 'bad', authorization: null }, deps())).ok, false);
     assert.equal((await authorizeLeadIntake({ apiKey: null, authorization: null }, deps())).ok, false);
});

test('an OAuth token of scope nokan:leads granted by an owner is accepted', async () => {
     assert.deepEqual(await authorizeLeadIntake({ apiKey: null, authorization: 'Bearer nmcp_at_leads' }, deps()), { ok: true, via: 'oauth' });
});

test('tickets, unknown and expired tokens are rejected, even beside a valid key', async () => {
     assert.equal((await authorizeLeadIntake({ apiKey: null, authorization: 'Bearer nmcp_at_tickets' }, deps())).ok, false);
     assert.equal((await authorizeLeadIntake({ apiKey: 'good-key', authorization: 'Bearer nmcp_at_unknown' }, deps())).ok, false);
});

test('the grant stops working once its user is no longer an owner', async () => {
     const r = await authorizeLeadIntake({ apiKey: null, authorization: 'Bearer nmcp_at_leads' }, deps({ isOwner: async () => false }));
     assert.equal(r.ok, false);
});
