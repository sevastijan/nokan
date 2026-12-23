/**
 * Who may manage a board's API tokens.
 *
 * @module app/lib/public-api/token-access
 */

import type { Db } from '@/server/db/client';

export type TokenAccessResult =
	| { ok: true; userId: string }
	| { ok: false; status: 401 | 403 | 404; error: string };

/**
 * Decides whether the signed-in user may manage a board's API tokens.
 *
 * The rule mirrors member management: the board creator and workspace owners
 * always qualify; a project manager qualifies on the boards they belong to.
 * A token reads and writes the whole board, so a role alone must not open a
 * board its holder cannot open in the app.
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

	if (board.user_id === user.id || user.role === 'OWNER') return { ok: true, userId: user.id };
	if (user.role === 'PROJECT_MANAGER') {
		const member = await db.team_members.count({ where: { user_id: user.id, teams: { board_id: boardId } } });
		if (member > 0) return { ok: true, userId: user.id };
	}
	return { ok: false, status: 403, error: 'Access denied' };
}
