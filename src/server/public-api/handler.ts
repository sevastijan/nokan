/**
 * Route wrapper for the public API: authenticates the board token, checks the
 * permission and rate limit, and maps thrown RpcErrors to JSON responses with
 * the rate-limit headers.
 *
 * @module server/public-api/handler
 */

import type { NextRequest } from 'next/server';
import { authenticatePublicApi, successResponse } from '@/app/lib/public-api/auth-middleware';
import type { ApiTokenPermissions, PublicApiContext } from '@/app/lib/public-api/types';
import { getDb, type Db } from '@/server/db/client';
import { RpcError } from '@/server/rpc/errors';

/** Result of a public API operation: body and HTTP status (default 200). */
export interface PublicResult {
     status?: number;
     body: unknown;
}

/**
 * @param request - Incoming request
 * @param permission - Permission the token must hold
 * @param label - Log label
 * @param run - Operation for the token's board
 * @returns JSON response
 */
export async function withPublicApi(
     request: NextRequest,
     permission: keyof ApiTokenPermissions,
     label: string,
     run: (ctx: { db: Db; api: PublicApiContext }) => Promise<PublicResult>,
): Promise<Response> {
     const auth = await authenticatePublicApi(request, permission);
     if (!auth.success) return auth.error;
     try {
          const result = await run({ db: getDb(), api: auth.context });
          return successResponse(result.body, auth.headers, result.status ?? 200);
     } catch (err) {
          if (err instanceof RpcError) return successResponse({ error: err.message }, auth.headers, err.status);
          console.error(`[public-api] ${label} failed:`, err);
          return successResponse({ error: 'Internal server error' }, auth.headers, 500);
     }
}

/**
 * Reads a JSON object body.
 *
 * @param request - Incoming request
 * @returns Parsed object
 * @throws RpcError 400 for invalid JSON or a non-object body
 */
export async function jsonBody<T extends object>(request: Request): Promise<Partial<T>> {
     const body = await request.json().catch(() => undefined);
     if (!body || typeof body !== 'object' || Array.isArray(body)) throw new RpcError(400, 'Invalid JSON body');
     return body as Partial<T>;
}
