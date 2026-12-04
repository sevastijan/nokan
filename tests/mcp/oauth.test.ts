/**
 * Tests of the OAuth server logic with an in-memory store.
 * Run: npm run test:mcp
 *
 * @module tests/mcp/oauth
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'crypto';
import { OAuthService, ClientRegistrationError } from '../../src/app/lib/oauth/service';
import { isAllowedRedirectUri } from '../../src/app/lib/oauth/redirect-uris';
import { validateAuthorizeRequest, decideAuthorization } from '../../src/app/lib/oauth/authorize';
import type { AuthorizationCodeRecord, OAuthClientRecord, OAuthStore, TokenRecord } from '../../src/app/lib/oauth/store';

/** In-memory OAuthStore for tests. */
class MemoryStore implements OAuthStore {
     clients = new Map<string, OAuthClientRecord>();
     codes = new Map<string, AuthorizationCodeRecord>();
     tokens: TokenRecord[] = [];

     async findClient(id: string) {
          return this.clients.get(id) ?? null;
     }
     async createClient(c: OAuthClientRecord) {
          this.clients.set(c.clientId, c);
     }
     async createCode(c: Omit<AuthorizationCodeRecord, 'usedAt'>) {
          this.codes.set(c.codeHash, { ...c, usedAt: null });
     }
     async findCode(h: string) {
          return this.codes.get(h) ?? null;
     }
     async claimCode(h: string, now: Date) {
          const c = this.codes.get(h);
          if (!c || c.usedAt || c.expiresAt <= now) return false;
          c.usedAt = now;
          return true;
     }
     async createToken(t: Omit<TokenRecord, 'id' | 'revokedAt'>) {
          this.tokens.push({ ...t, id: String(this.tokens.length + 1), revokedAt: null });
     }
     async findTokenByAccess(h: string) {
          return this.tokens.find((t) => t.accessHash === h) ?? null;
     }
     async findTokenByRefresh(h: string) {
          return this.tokens.find((t) => t.refreshHash === h) ?? null;
     }
     async revokeByRefresh(h: string, now: Date) {
          const t = this.tokens.find((x) => x.refreshHash === h && !x.revokedAt);
          if (!t) return false;
          t.revokedAt = now;
          return true;
     }
     async revokeById(id: string, now: Date) {
          const t = this.tokens.find((x) => x.id === id);
          if (t && !t.revokedAt) t.revokedAt = now;
     }
     async touchToken() {}
}

const REDIRECT = 'https://claude.ai/api/mcp/auth_callback';
const VERIFIER = 'a'.repeat(64);
const CHALLENGE = createHash('sha256').update(VERIFIER).digest('base64url');

/**
 * @param now - Clock for the service
 * @returns Service, store and a registered client id
 */
async function setup(now: () => Date = () => new Date()) {
     const store = new MemoryStore();
     const oauth = new OAuthService(store, now);
     const { client_id } = await oauth.registerClient({ clientName: 'Claude', redirectUris: [REDIRECT] });
     return { store, oauth, clientId: client_id };
}

test('redirect allowlist accepts hosted callbacks and loopback only', () => {
     assert.ok(isAllowedRedirectUri(REDIRECT));
     assert.ok(isAllowedRedirectUri('http://localhost:33418/callback'));
     assert.ok(isAllowedRedirectUri('http://127.0.0.1/cb'));
     assert.ok(!isAllowedRedirectUri('https://evil.example/cb'));
     assert.ok(!isAllowedRedirectUri('http://user:pw@localhost/cb'));
     assert.ok(!isAllowedRedirectUri('https://localhost/cb'));
});

test('registration rejects disallowed redirect URIs', async () => {
     const oauth = new OAuthService(new MemoryStore());
     await assert.rejects(oauth.registerClient({ redirectUris: ['https://evil.example/cb'] }), ClientRegistrationError);
     await assert.rejects(oauth.registerClient({ redirectUris: [] }), ClientRegistrationError);
});

test('full code flow issues a working access token; code is single use', async () => {
     const { oauth, clientId } = await setup();
     const code = await oauth.issueCode({ clientId, userId: 'u1', redirectUri: REDIRECT, codeChallenge: CHALLENGE, scope: 'nokan:mcp' });
     const pair = await oauth.exchangeCode({ code, clientId, redirectUri: REDIRECT, codeVerifier: VERIFIER });
     assert.ok(pair);
     assert.equal((await oauth.resolveAccessToken(pair.access_token))?.userId, 'u1');
     assert.equal(await oauth.exchangeCode({ code, clientId, redirectUri: REDIRECT, codeVerifier: VERIFIER }), null);
});

test('exchange fails on wrong verifier, client or redirect URI', async () => {
     const { oauth, clientId } = await setup();
     const issue = () => oauth.issueCode({ clientId, userId: 'u1', redirectUri: REDIRECT, codeChallenge: CHALLENGE, scope: 'nokan:mcp' });
     assert.equal(await oauth.exchangeCode({ code: await issue(), clientId, redirectUri: REDIRECT, codeVerifier: 'b'.repeat(64) }), null);
     assert.equal(await oauth.exchangeCode({ code: await issue(), clientId: 'other', redirectUri: REDIRECT, codeVerifier: VERIFIER }), null);
     assert.equal(await oauth.exchangeCode({ code: await issue(), clientId, redirectUri: 'http://localhost/x', codeVerifier: VERIFIER }), null);
});

test('expired code and expired access token are rejected', async () => {
     let now = new Date('2026-01-01T00:00:00Z');
     const { oauth, clientId } = await setup(() => now);
     const code = await oauth.issueCode({ clientId, userId: 'u1', redirectUri: REDIRECT, codeChallenge: CHALLENGE, scope: 'nokan:mcp' });
     now = new Date('2026-01-01T00:11:00Z');
     assert.equal(await oauth.exchangeCode({ code, clientId, redirectUri: REDIRECT, codeVerifier: VERIFIER }), null);

     const code2 = await oauth.issueCode({ clientId, userId: 'u1', redirectUri: REDIRECT, codeChallenge: CHALLENGE, scope: 'nokan:mcp' });
     const pair = await oauth.exchangeCode({ code: code2, clientId, redirectUri: REDIRECT, codeVerifier: VERIFIER });
     assert.ok(pair);
     now = new Date(now.getTime() + 61 * 60 * 1000);
     assert.equal(await oauth.resolveAccessToken(pair.access_token), null);
});

test('refresh rotates the pair and rejects replay', async () => {
     const { oauth, clientId } = await setup();
     const code = await oauth.issueCode({ clientId, userId: 'u1', redirectUri: REDIRECT, codeChallenge: CHALLENGE, scope: 'nokan:mcp' });
     const first = await oauth.exchangeCode({ code, clientId, redirectUri: REDIRECT, codeVerifier: VERIFIER });
     assert.ok(first);
     const second = await oauth.refreshTokens({ refreshToken: first.refresh_token, clientId });
     assert.ok(second);
     assert.notEqual(second.access_token, first.access_token);
     assert.equal(await oauth.refreshTokens({ refreshToken: first.refresh_token, clientId }), null);
     assert.equal(await oauth.resolveAccessToken(first.access_token), null, 'revoked pair no longer authenticates');
     assert.equal((await oauth.resolveAccessToken(second.access_token))?.userId, 'u1');
});

test('authorize validation never redirects to an unregistered URI', async () => {
     const { oauth, clientId } = await setup();
     const bad = await validateAuthorizeRequest(oauth, { client_id: clientId, redirect_uri: 'https://evil.example/cb', response_type: 'code' });
     assert.deepEqual(bad.ok ? null : bad.kind, 'page');

     const noPkce = await validateAuthorizeRequest(oauth, { client_id: clientId, redirect_uri: REDIRECT, response_type: 'code', state: 's' });
     assert.ok(!noPkce.ok && noPkce.kind === 'redirect' && noPkce.redirectUrl.startsWith(REDIRECT) && noPkce.redirectUrl.includes('state=s'));

     const ok = await validateAuthorizeRequest(oauth, { client_id: clientId, redirect_uri: REDIRECT, response_type: 'code', code_challenge: CHALLENGE, code_challenge_method: 'S256' });
     assert.ok(ok.ok);
});

test('consent decision: deny and anonymous get access_denied, approve gets a code', async () => {
     const { oauth, clientId } = await setup();
     const req = { clientId, redirectUri: REDIRECT, codeChallenge: CHALLENGE, state: 'xyz' };
     assert.match(await decideAuthorization(oauth, req, 'u1', false), /error=access_denied/);
     assert.match(await decideAuthorization(oauth, req, null, true), /error=access_denied/);
     const approved = new URL(await decideAuthorization(oauth, req, 'u1', true));
     assert.ok(approved.searchParams.get('code')?.startsWith('nmcp_code_'));
     assert.equal(approved.searchParams.get('state'), 'xyz');
     await assert.rejects(decideAuthorization(oauth, { ...req, redirectUri: 'https://evil.example/cb' }, 'u1', true));
});

test('scope: missing means MCP, tickets is accepted, anything else is invalid_scope', async () => {
     const { oauth, clientId } = await setup();
     const base = { client_id: clientId, redirect_uri: REDIRECT, response_type: 'code', code_challenge: CHALLENGE, code_challenge_method: 'S256' };
     const mcp = await validateAuthorizeRequest(oauth, base);
     assert.ok(mcp.ok && mcp.request.scope === 'nokan:mcp');
     const tickets = await validateAuthorizeRequest(oauth, { ...base, scope: 'nokan:tickets' });
     assert.ok(tickets.ok && tickets.request.scope === 'nokan:tickets');
     const bad = await validateAuthorizeRequest(oauth, { ...base, scope: 'admin', state: 's' });
     assert.ok(!bad.ok && bad.kind === 'redirect' && bad.redirectUrl.includes('error=invalid_scope'));
});

test('tickets consent needs an accessible board and binds the token pair to it, also after refresh', async () => {
     const { oauth, clientId } = await setup();
     const req = { clientId, redirectUri: REDIRECT, codeChallenge: CHALLENGE, state: 'x', scope: 'nokan:tickets' };
     const canAccess = async (_u: string, b: string) => b === 'board-ok';

     assert.match(await decideAuthorization(oauth, req, 'u1', true, { boardId: undefined, canAccess }), /error=access_denied/);
     assert.match(await decideAuthorization(oauth, req, 'u1', true, { boardId: 'board-other', canAccess }), /error=access_denied/);

     const code = new URL(await decideAuthorization(oauth, req, 'u1', true, { boardId: 'board-ok', canAccess })).searchParams.get('code')!;
     const pair = await oauth.exchangeCode({ code, clientId, redirectUri: REDIRECT, codeVerifier: VERIFIER });
     assert.ok(pair);
     assert.equal(pair.scope, 'nokan:tickets');
     assert.equal(pair.board_id, 'board-ok');
     assert.deepEqual(
          { scope: (await oauth.resolveAccessToken(pair.access_token))?.scope, boardId: (await oauth.resolveAccessToken(pair.access_token))?.boardId },
          { scope: 'nokan:tickets', boardId: 'board-ok' }
     );

     const refreshed = await oauth.refreshTokens({ refreshToken: pair.refresh_token, clientId });
     assert.equal(refreshed?.board_id, 'board-ok');
});

test('scope nokan:leads is accepted and only an owner can grant it, without a board', async () => {
     const { oauth, clientId } = await setup();
     const base = { client_id: clientId, redirect_uri: REDIRECT, response_type: 'code', code_challenge: CHALLENGE, code_challenge_method: 'S256' };
     const leads = await validateAuthorizeRequest(oauth, { ...base, scope: 'nokan:leads' });
     assert.ok(leads.ok && leads.request.scope === 'nokan:leads');

     const req = { clientId, redirectUri: REDIRECT, codeChallenge: CHALLENGE, state: 'l', scope: 'nokan:leads' };
     assert.match(await decideAuthorization(oauth, req, 'u1', true), /error=access_denied/);
     assert.match(await decideAuthorization(oauth, req, 'u1', true, undefined, async () => false), /error=access_denied/);

     const code = new URL(await decideAuthorization(oauth, req, 'u1', true, undefined, async (u) => u === 'u1')).searchParams.get('code')!;
     const pair = await oauth.exchangeCode({ code, clientId, redirectUri: REDIRECT, codeVerifier: VERIFIER });
     assert.equal(pair?.scope, 'nokan:leads');
     assert.equal(pair?.board_id, undefined);
});

test('MCP grants carry no board', async () => {
     const { oauth, clientId } = await setup();
     const code = new URL(await decideAuthorization(oauth, { clientId, redirectUri: REDIRECT, codeChallenge: CHALLENGE }, 'u1', true)).searchParams.get('code')!;
     const pair = await oauth.exchangeCode({ code, clientId, redirectUri: REDIRECT, codeVerifier: VERIFIER });
     assert.equal(pair?.board_id, undefined);
     assert.equal((await oauth.resolveAccessToken(pair!.access_token))?.boardId, null);
});

test('app callbacks from OAUTH_APP_REDIRECT_URIS are allowed exactly, https only', () => {
     const env = { OAUTH_APP_REDIRECT_URIS: 'https://api.frostbase.pl/api/integrations/nokan/callback, http://insecure.example/cb' };
     assert.ok(isAllowedRedirectUri('https://api.frostbase.pl/api/integrations/nokan/callback', env));
     assert.ok(!isAllowedRedirectUri('https://api.frostbase.pl/api/integrations/nokan/callback/x', env));
     assert.ok(!isAllowedRedirectUri('http://insecure.example/cb', env));
     assert.ok(!isAllowedRedirectUri('https://api.frostbase.pl/api/integrations/nokan/callback', {}));
});

test('the FrostBase callback is built in, matched exactly without configuration', () => {
     assert.ok(isAllowedRedirectUri('https://crm.frostbase.pl/api/integrations/nokan/callback', {}));
     assert.ok(!isAllowedRedirectUri('https://crm.frostbase.pl/api/integrations/nokan/callback/x', {}));
     assert.ok(!isAllowedRedirectUri('http://crm.frostbase.pl/api/integrations/nokan/callback', {}));
});

test('revocation ends the pair for its own client only', async () => {
     const { oauth, clientId } = await setup();
     const code = await oauth.issueCode({ clientId, userId: 'u1', redirectUri: REDIRECT, codeChallenge: CHALLENGE, scope: 'nokan:mcp' });
     const pair = (await oauth.exchangeCode({ code, clientId, redirectUri: REDIRECT, codeVerifier: VERIFIER }))!;
     await oauth.revokeToken({ token: pair.refresh_token, clientId: 'someone-else' });
     assert.ok(await oauth.resolveAccessToken(pair.access_token), 'other client cannot revoke');
     await oauth.revokeToken({ token: pair.refresh_token, clientId });
     assert.equal(await oauth.resolveAccessToken(pair.access_token), null);
     assert.equal(await oauth.refreshTokens({ refreshToken: pair.refresh_token, clientId }), null);
     await oauth.revokeToken({ token: 'nmcp_rt_unknown', clientId });
});
