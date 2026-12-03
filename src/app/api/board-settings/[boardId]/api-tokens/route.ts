/**
 * Board API tokens: list (GET), create (POST), update (PATCH ?tokenId) and
 * revoke (DELETE ?tokenId). The board creator and managers may manage them.
 *
 * @module app/api/board-settings/[boardId]/api-tokens
 */

import { NextRequest, NextResponse } from 'next/server';
import { withUser } from '@/server/http/route';
import { RpcError, badRequest, notFound } from '@/server/rpc/errors';
import { serialize } from '@/server/db/serialize';
import type { Db } from '@/server/db/client';
import type { CurrentUser } from '@/server/auth/current-user';
import { generateApiToken } from '@/app/lib/public-api/token-utils';
import { resolveTokenAccess } from '@/app/lib/public-api/token-access';
import type { ApiTokenPermissions, CreateTokenInput, CreateTokenResponse } from '@/app/lib/public-api/types';

export const dynamic = 'force-dynamic';

interface RouteParams {
     params: Promise<{ boardId: string }>;
}

/** Columns shown in the token list (never the hash). */
const LIST_COLUMNS = { id: true, token_prefix: true, name: true, permissions: true, is_active: true, created_at: true, last_used_at: true, expires_at: true } as const;

/**
 * @param db - Prisma client
 * @param user - Caller
 * @param boardId - Board
 * @returns Caller id when allowed
 * @throws RpcError with the status from resolveTokenAccess
 */
async function requireTokenAccess(db: Db, user: CurrentUser, boardId: string): Promise<string> {
     const access = await resolveTokenAccess(db, boardId, user.email);
     if (!access.ok) throw new RpcError(access.status, access.error);
     return access.userId;
}

/**
 * @param value - Raw permissions
 * @param base - Defaults for missing flags
 * @returns Permissions with boolean flags only
 */
function toPermissions(value: unknown, base: ApiTokenPermissions): ApiTokenPermissions {
     const v = (value && typeof value === 'object' ? value : {}) as Partial<Record<keyof ApiTokenPermissions, unknown>>;
     const flag = (k: keyof ApiTokenPermissions) => (typeof v[k] === 'boolean' ? (v[k] as boolean) : base[k]);
     return { read: flag('read'), write: flag('write'), delete: flag('delete') };
}

/**
 * @param value - Raw expiry
 * @returns Date, null, or undefined when absent
 * @throws RpcError 400 for an invalid date
 */
function toExpiry(value: unknown): Date | null | undefined {
     if (value === undefined) return undefined;
     if (value === null || value === '') return null;
     const date = new Date(String(value));
     if (Number.isNaN(date.getTime())) throw badRequest('Invalid expires_at');
     return date;
}

/**
 * @param request - Incoming request
 * @param route - Route params
 * @returns { data: tokens }
 */
export async function GET(_request: NextRequest, { params }: RouteParams) {
     return withUser('api-tokens', async ({ db, user }) => {
          const { boardId } = await params;
          await requireTokenAccess(db, user, boardId);
          const rows = await db.board_api_tokens.findMany({ where: { board_id: boardId }, select: LIST_COLUMNS, orderBy: { created_at: 'desc' } });
          return { data: serialize('board_api_tokens', rows) };
     });
}

/**
 * @param request - Incoming request (JSON: name?, permissions?, expires_at?)
 * @param route - Route params
 * @returns 201 { data: token with the full secret, shown once, warning }
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
     return withUser('api-tokens', async ({ db, user }) => {
          const { boardId } = await params;
          const userId = await requireTokenAccess(db, user, boardId);
          const body = (await request.json().catch(() => ({}))) as Partial<CreateTokenInput>;
          const permissions = toPermissions(body.permissions, { read: true, write: false, delete: false });
          const { token, hash, prefix } = generateApiToken();
          const row = await db.board_api_tokens.create({
               data: {
                    board_id: boardId,
                    token_hash: hash,
                    token_prefix: prefix,
                    name: typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 255) : 'API Token',
                    permissions: { ...permissions },
                    created_by: userId,
                    expires_at: toExpiry(body.expires_at) ?? null,
               },
               select: { id: true, token_prefix: true, name: true, created_at: true, expires_at: true },
          });
          const data: CreateTokenResponse = {
               id: row.id,
               token,
               token_prefix: row.token_prefix,
               name: row.name,
               permissions,
               created_at: (row.created_at ?? new Date()).toISOString(),
               expires_at: row.expires_at?.toISOString() ?? null,
          };
          return NextResponse.json({ data, warning: 'This is the only time the full token will be shown. Please save it securely.' }, { status: 201 });
     });
}

/**
 * @param request - Incoming request (?tokenId; JSON: name?, permissions?, is_active?, expires_at?)
 * @param route - Route params
 * @returns { data: token }
 */
export async function PATCH(request: NextRequest, { params }: RouteParams) {
     return withUser('api-tokens', async ({ db, user }) => {
          const { boardId } = await params;
          const tokenId = request.nextUrl.searchParams.get('tokenId');
          if (!tokenId) throw badRequest('Token ID required');
          await requireTokenAccess(db, user, boardId);
          const current = await db.board_api_tokens.findFirst({ where: { id: tokenId, board_id: boardId }, select: { permissions: true } }).catch(() => null);
          if (!current) throw notFound('Token not found');

          const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
          const data: { name?: string; permissions?: ApiTokenPermissions; is_active?: boolean; expires_at?: Date | null } = {};
          if (typeof body.name === 'string') data.name = body.name.slice(0, 255);
          if (body.permissions !== undefined) data.permissions = toPermissions(body.permissions, current.permissions as unknown as ApiTokenPermissions);
          if (typeof body.is_active === 'boolean') data.is_active = body.is_active;
          const expires = toExpiry(body.expires_at);
          if (expires !== undefined) data.expires_at = expires;
          if (Object.keys(data).length === 0) throw badRequest('No valid fields to update');

          const row = await db.board_api_tokens.update({
               where: { id: tokenId },
               data: { ...data, permissions: data.permissions ? { ...data.permissions } : undefined, updated_at: new Date() },
               select: LIST_COLUMNS,
          });
          return { data: serialize('board_api_tokens', row) };
     });
}

/**
 * @param request - Incoming request (?tokenId)
 * @param route - Route params
 * @returns { success: true }
 */
export async function DELETE(request: NextRequest, { params }: RouteParams) {
     return withUser('api-tokens', async ({ db, user }) => {
          const { boardId } = await params;
          const tokenId = request.nextUrl.searchParams.get('tokenId');
          if (!tokenId) throw badRequest('Token ID required');
          await requireTokenAccess(db, user, boardId);
          const { count } = await db.board_api_tokens.updateMany({ where: { id: tokenId, board_id: boardId }, data: { is_active: false } }).catch(() => ({ count: 0 }));
          if (count === 0) throw notFound('Token not found');
          return { success: true, message: 'Token revoked successfully' };
     });
}
