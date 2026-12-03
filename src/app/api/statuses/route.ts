/**
 * Statuses of a board: list (GET ?board_id), create (POST), update (PATCH),
 * delete (DELETE ?id). Every call needs access to the board; clients may only read.
 *
 * @module app/api/statuses
 */

import { NextRequest } from 'next/server';
import { withUser } from '@/server/http/route';
import { assertBoardAccess } from '@/server/auth/access';
import { badRequest, forbidden, notFound } from '@/server/rpc/errors';
import { serialize } from '@/server/db/serialize';
import type { Db } from '@/server/db/client';
import type { CurrentUser } from '@/server/auth/current-user';

export const dynamic = 'force-dynamic';

/** Status fields a caller may set. */
interface StatusInput {
     board_id?: unknown;
     id?: unknown;
     label?: unknown;
     color?: unknown;
     order_index?: unknown;
}

/**
 * @param user - Caller
 * @throws RpcError 403 for clients
 */
function assertCanEdit(user: CurrentUser): void {
     if (user.role === 'CLIENT') throw forbidden();
}

/**
 * Loads a status and checks access to its board.
 *
 * @param db - Prisma client
 * @param user - Caller
 * @param id - Status id
 * @returns Board id of the status
 */
async function statusBoard(db: Db, user: CurrentUser, id: unknown): Promise<string> {
     if (typeof id !== 'string' || !id) throw badRequest('id is required');
     const row = await db.statuses.findUnique({ where: { id }, select: { board_id: true } }).catch(() => null);
     if (!row) throw notFound('Status not found');
     await assertBoardAccess(db, user, row.board_id);
     return row.board_id;
}

/**
 * @param request - Incoming request
 * @returns Statuses ordered by position
 */
export async function GET(request: NextRequest) {
     return withUser('statuses', async ({ db, user }) => {
          const boardId = request.nextUrl.searchParams.get('board_id');
          if (!boardId) throw badRequest('board_id is required');
          await assertBoardAccess(db, user, boardId);
          const rows = await db.statuses.findMany({ where: { board_id: boardId }, orderBy: { order_index: 'asc' } });
          return serialize('statuses', rows);
     });
}

/**
 * @param request - Incoming request (JSON: board_id, label, color?, order_index?)
 * @returns Created status
 */
export async function POST(request: NextRequest) {
     return withUser('statuses', async ({ db, user }) => {
          assertCanEdit(user);
          const body = (await request.json().catch(() => ({}))) as StatusInput;
          if (typeof body.board_id !== 'string' || typeof body.label !== 'string' || !body.label.trim()) throw badRequest('board_id and label are required');
          await assertBoardAccess(db, user, body.board_id);
          const row = await db.statuses.create({
               data: {
                    board_id: body.board_id,
                    label: body.label.trim().slice(0, 100),
                    color: typeof body.color === 'string' && /^#[0-9a-f]{6}$/i.test(body.color) ? body.color : '#94a3b8',
                    order_index: Number.isInteger(body.order_index) ? (body.order_index as number) : 0,
               },
          });
          return serialize('statuses', row);
     });
}

/**
 * @param request - Incoming request (JSON: id, label?, color?, order_index?)
 * @returns Updated status
 */
export async function PATCH(request: NextRequest) {
     return withUser('statuses', async ({ db, user }) => {
          assertCanEdit(user);
          const body = (await request.json().catch(() => ({}))) as StatusInput;
          await statusBoard(db, user, body.id);
          const data: { label?: string; color?: string; order_index?: number } = {};
          if (typeof body.label === 'string' && body.label.trim()) data.label = body.label.trim().slice(0, 100);
          if (typeof body.color === 'string' && /^#[0-9a-f]{6}$/i.test(body.color)) data.color = body.color;
          if (Number.isInteger(body.order_index)) data.order_index = body.order_index as number;
          const row = await db.statuses.update({ where: { id: body.id as string }, data: { ...data, updated_at: new Date() } });
          return serialize('statuses', row);
     });
}

/**
 * @param request - Incoming request (?id=)
 * @returns { success: true }
 */
export async function DELETE(request: NextRequest) {
     return withUser('statuses', async ({ db, user }) => {
          assertCanEdit(user);
          const id = request.nextUrl.searchParams.get('id');
          await statusBoard(db, user, id);
          await db.statuses.delete({ where: { id: id as string } });
          return { success: true };
     });
}
