/**
 * Who may manage a board's API tokens.
 *
 * @module app/lib/public-api/token-access
 */

import type { Db } from '@/server/db/client';

/** Global roles allowed to manage any board's API tokens. */
const MANAGEMENT_ROLES = ['OWNER', 'PROJECT_MANAGER'];

export type TokenAccessResult =
	| { ok: true; userId: string }
	| { ok: false; status: 401 | 403 | 404; error: string };

/**
 * Decides whether the signed-in user may manage a board's API tokens.
 *
 * The rule mirrors member management: the board creator always qualifies, and
 * so does anyone holding a global management role. Gating on the global role
 * alone locked creators with the default MEMBER role out of their own boards.
 *
 * @param db - Prisma client
 * @param boardId - Board
 * @param sessionEmail - E-mail of the signed-in user
 * @returns The user id, or the status and error to answer with
 */
export async function resolveTokenAccess(db: Db, boardId: string, sessionEmail: string): Promise<TokenAccessResult> {
	const user = await db.users.findUnique({ where: { email: sessionEmail }, select: { id: true, role: true } });
	if (!user) return { ok: false, status: 404, error: 'User not found' };

	const board = await db.boards.findUnique({ where: { id: boardId }, select: { user_id: true } }).catch(() => null);
	if (!board) return { ok: false, status: 404, error: 'Board not found' };

	const isBoardOwner = board.user_id === user.id;
	const hasManagementRole = MANAGEMENT_ROLES.includes(user.role ?? '');
	if (!isBoardOwner && !hasManagementRole) return { ok: false, status: 403, error: 'Access denied' };

	return { ok: true, userId: user.id };
}
