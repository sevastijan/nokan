/**
 * OAuth server flows on the PostgreSQL store: codes, token pairs, rotation,
 * revocation and board-bound grants.
 *
 * @module tests/db/oauth-store
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { useTestDatabase, createUser, createBoard, getDb } from './harness';
import { OAuthService } from '@/app/lib/oauth/service';
import { PrismaOAuthStore } from '@/app/lib/oauth/prisma-store';
import { hashSecret } from '@/app/lib/oauth/crypto';
import { listGrantableBoards, userCanAccessBoard } from '@/app/lib/oauth/board-access';

useTestDatabase();

const REDIRECT = 'https://claude.ai/api/mcp/auth_callback';
const VERIFIER = 'a'.repeat(64);
const CHALLENGE = createHash('sha256').update(VERIFIER).digest('base64url');

/**
 * @param now - Clock for the service
 * @returns Service and a registered client id
 */
async function setup(now: () => Date = () => new Date()) {
     const oauth = new OAuthService(new PrismaOAuthStore(), now);
     const { client_id } = await oauth.registerClient({ clientName: 'Claude', redirectUris: [REDIRECT] });
     return { oauth, clientId: client_id };
}

test('client registration is stored; code flow issues a token; a code is single use', async () => {
     const user = await createUser();
     const { oauth, clientId } = await setup();
     const client = await getDb().oauth_clients.findUnique({ where: { client_id: clientId } });
     assert.deepEqual(client?.redirect_uris, [REDIRECT]);

     const code = await oauth.issueCode({ clientId, userId: user.id, redirectUri: REDIRECT, codeChallenge: CHALLENGE, scope: 'nokan:mcp' });
     const pair = await oauth.exchangeCode({ code, clientId, redirectUri: REDIRECT, codeVerifier: VERIFIER });
     assert.ok(pair);
     assert.equal((await oauth.resolveAccessToken(pair.access_token))?.userId, user.id);
     assert.equal(await oauth.exchangeCode({ code, clientId, redirectUri: REDIRECT, codeVerifier: VERIFIER }), null);
     // Only hashes are stored
     const row = await getDb().oauth_tokens.findFirst();
     assert.notEqual(row?.access_hash, pair.access_token);
     assert.ok(row?.last_used_at, 'resolving a token records its use');
});

test('concurrent exchanges of one code: exactly one wins', async () => {
     const user = await createUser();
     const { oauth, clientId } = await setup();
     const code = await oauth.issueCode({ clientId, userId: user.id, redirectUri: REDIRECT, codeChallenge: CHALLENGE, scope: 'nokan:mcp' });
     const results = await Promise.all(Array.from({ length: 5 }, () => oauth.exchangeCode({ code, clientId, redirectUri: REDIRECT, codeVerifier: VERIFIER })));
     assert.equal(results.filter(Boolean).length, 1);
});

test('expired code and expired access token are rejected', async () => {
     const user = await createUser();
     let now = new Date('2026-01-01T00:00:00Z');
     const { oauth, clientId } = await setup(() => now);
     const code = await oauth.issueCode({ clientId, userId: user.id, redirectUri: REDIRECT, codeChallenge: CHALLENGE, scope: 'nokan:mcp' });
     now = new Date('2026-01-01T00:11:00Z');
     assert.equal(await oauth.exchangeCode({ code, clientId, redirectUri: REDIRECT, codeVerifier: VERIFIER }), null);

     const code2 = await oauth.issueCode({ clientId, userId: user.id, redirectUri: REDIRECT, codeChallenge: CHALLENGE, scope: 'nokan:mcp' });
     const pair = await oauth.exchangeCode({ code: code2, clientId, redirectUri: REDIRECT, codeVerifier: VERIFIER });
     assert.ok(pair);
     now = new Date(now.getTime() + 61 * 60 * 1000);
     assert.equal(await oauth.resolveAccessToken(pair.access_token), null);
});

test('refresh rotates the pair and rejects replay; revoke ends a pair', async () => {
     const user = await createUser();
     const { oauth, clientId } = await setup();
     const code = await oauth.issueCode({ clientId, userId: user.id, redirectUri: REDIRECT, codeChallenge: CHALLENGE, scope: 'nokan:mcp' });
     const first = await oauth.exchangeCode({ code, clientId, redirectUri: REDIRECT, codeVerifier: VERIFIER });
     assert.ok(first);
     const second = await oauth.refreshTokens({ refreshToken: first.refresh_token, clientId });
     assert.ok(second);
     assert.equal(await oauth.refreshTokens({ refreshToken: first.refresh_token, clientId }), null);
     assert.equal(await oauth.resolveAccessToken(first.access_token), null);
     assert.equal((await oauth.resolveAccessToken(second.access_token))?.userId, user.id);

     const store = new PrismaOAuthStore();
     assert.equal(await store.revokeByRefresh(hashSecret(second.refresh_token), new Date()), true);
     assert.equal(await oauth.resolveAccessToken(second.access_token), null);
});

test('tickets grants keep their board through refresh; board access follows ownership and teams', async () => {
     const owner = await createUser();
     const member = await createUser();
     const stranger = await createUser();
     const board = await createBoard(owner, { title: 'Support', members: [member] });
     assert.deepEqual((await listGrantableBoards(member.id)).map((b) => b.title), ['Support']);
     assert.equal(await userCanAccessBoard(member.id, board.id), true);
     assert.equal(await userCanAccessBoard(stranger.id, board.id), false);

     const { oauth, clientId } = await setup();
     const code = await oauth.issueCode({ clientId, userId: member.id, redirectUri: REDIRECT, codeChallenge: CHALLENGE, scope: 'nokan:tickets', boardId: board.id });
     const pair = await oauth.exchangeCode({ code, clientId, redirectUri: REDIRECT, codeVerifier: VERIFIER });
     assert.equal(pair?.board_id, board.id);
     const refreshed = await oauth.refreshTokens({ refreshToken: pair!.refresh_token, clientId });
     assert.equal(refreshed?.board_id, board.id);
     assert.equal((await oauth.resolveAccessToken(refreshed!.access_token))?.boardId, board.id);
});
