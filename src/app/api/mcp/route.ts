/**
 * Nokan MCP endpoint: stateless Streamable HTTP with JSON responses (no
 * sessions, no SSE). Auth: OAuth bearer token issued by this app; the user is
 * reloaded from the database on every request.
 *
 * @module app/api/mcp
 */

import { randomUUID } from 'crypto';
import { getDb } from '@/server/db/client';
import { checkRateLimit } from '@/app/lib/public-api/rate-limiter';
import { getAppUrl, OAUTH_SCOPE } from '@/app/lib/oauth/config';
import { corsPreflight, json, withCors } from '@/app/lib/oauth/http';
import { getOAuthService } from '@/app/lib/oauth/prisma-store';
import { createAuditWriter } from '@/app/lib/mcp/audit';
import { notifySlackSafely } from '@/app/lib/slack/sendSlackNotification';
import { handleMcpBody, rpcError, RPC_ERRORS } from '@/app/lib/mcp/protocol';
import { NokanRepository } from '@/app/lib/mcp/repository';
import { NOKAN_MCP_SERVER } from '@/app/lib/mcp/server';
import type { McpContext } from '@/app/lib/mcp/tool';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CORS_METHODS = 'GET, POST, DELETE, OPTIONS';
const CORS_EXPOSE = 'WWW-Authenticate, Mcp-Session-Id';

/** Requests per minute allowed per user. */
const RATE_LIMIT_PER_MINUTE = 120;

/**
 * Adds this endpoint's CORS headers.
 *
 * @param res - Response
 * @returns Response with CORS headers
 */
const cors = (res: Response): Response => withCors(res, CORS_METHODS, CORS_EXPOSE);

/**
 * 401 pointing the client at the protected resource metadata (RFC 9728).
 *
 * @param error - OAuth error code for a rejected token
 * @returns Response
 */
function unauthorized(error?: 'invalid_token'): Response {
     const params = [`resource_metadata="${getAppUrl()}/.well-known/oauth-protected-resource"`];
     if (error) params.push(`error="${error}"`);
     return json({ error: error ?? 'unauthorized' }, 401, { 'WWW-Authenticate': `Bearer ${params.join(', ')}` });
}

/**
 * Authenticates the bearer token and builds the request context.
 *
 * @param request - Incoming request
 * @returns Context, or the error response to send
 */
async function authenticate(request: Request): Promise<McpContext | Response> {
     const match = /^Bearer\s+(\S+)\s*$/i.exec(request.headers.get('authorization') ?? '');
     if (!match) return unauthorized();

     const resolved = await getOAuthService().resolveAccessToken(match[1]);
     // Connector tokens (nokan:tickets) are limited to one board and the tickets API.
     if (!resolved || resolved.scope !== OAUTH_SCOPE) return unauthorized('invalid_token');

     const limit = checkRateLimit(`mcp:${resolved.userId}`, RATE_LIMIT_PER_MINUTE);
     if (!limit.allowed) {
          return json({ error: 'rate_limited' }, 429, { 'Retry-After': String(Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000))) });
     }

     const db = getDb();
     const user = await db.users.findUnique({ where: { id: resolved.userId }, select: { id: true, email: true, name: true, role: true } });
     // Outside testers have accounts only for their test runs
     if (!user || user.role === 'TESTER') return unauthorized('invalid_token');

     const requestId = randomUUID();
     return {
          user: { id: user.id, email: user.email, name: user.name ?? null },
          clientId: resolved.clientId,
          requestId,
          repo: new NokanRepository(db, user.id),
          audit: createAuditWriter(db, { userId: user.id, email: user.email, clientId: resolved.clientId, requestId }),
          notify: (payload) => notifySlackSafely(db, payload),
     };
}

/**
 * Handles one JSON-RPC message or batch.
 *
 * @param request - Incoming request
 * @returns JSON-RPC response, or 202 for notifications
 */
export async function POST(request: Request): Promise<Response> {
     let auth: McpContext | Response;
     try {
          auth = await authenticate(request);
     } catch (err) {
          console.error('[mcp] authentication failed', err);
          return cors(json(rpcError(null, RPC_ERRORS.internalError, 'Internal error'), 500));
     }
     if (auth instanceof Response) return cors(auth);

     let body: unknown;
     try {
          body = await request.json();
     } catch {
          return cors(json(rpcError(null, RPC_ERRORS.parseError, 'Parse error'), 400));
     }

     const outcome = await handleMcpBody(body, NOKAN_MCP_SERVER, auth);
     if (outcome.body === null) return cors(new Response(null, { status: 202 }));
     return cors(json(outcome.body, outcome.status));
}

/**
 * GET (SSE stream) and DELETE (session end) are not supported by a stateless server.
 *
 * @returns 405 response
 */
function methodNotAllowed(): Response {
     return cors(json(rpcError(null, -32000, 'Method not allowed.'), 405, { Allow: 'POST' }));
}

/**
 * @returns 405: no SSE stream on a stateless server
 */
export function GET(): Response {
     return methodNotAllowed();
}

/**
 * @returns 405: there are no sessions to terminate
 */
export function DELETE(): Response {
     return methodNotAllowed();
}

/**
 * @returns CORS preflight response
 */
export function OPTIONS(): Response {
     return corsPreflight(CORS_METHODS, CORS_EXPOSE);
}
