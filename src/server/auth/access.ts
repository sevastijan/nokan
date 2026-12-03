import type { Db } from '@/server/db/client';
import type { CurrentUser } from './current-user';
import { isOwner, isManager } from './current-user';
import { forbidden, notFound } from '@/server/rpc/errors';

/**
 * Board ids the user can open: boards they own, boards of their teams (the
 * team's own board and boards linked through team_boards) and boards they were
 * assigned to as a client. Workspace owners (role OWNER) can open every board,
 * which the caller handles with `canSeeAllBoards`.
 *
 * @param db - Prisma client.
 * @param userId - The user.
 * @returns Set of board ids.
 */
export async function accessibleBoardIds(db: Db, userId: string): Promise<Set<string>> {
     const [owned, memberships, clientOf] = await Promise.all([
          db.boards.findMany({ where: { user_id: userId }, select: { id: true } }),
          db.team_members.findMany({
               where: { user_id: userId },
               select: { teams: { select: { board_id: true, team_boards: { select: { board_id: true } } } } },
          }),
          db.board_clients.findMany({ where: { client_id: userId }, select: { board_id: true } }),
     ]);

     const ids = new Set<string>();
     for (const b of owned) ids.add(b.id);
     for (const m of memberships) {
          if (m.teams.board_id) ids.add(m.teams.board_id);
          for (const tb of m.teams.team_boards) ids.add(tb.board_id);
     }
     for (const c of clientOf) ids.add(c.board_id);
     return ids;
}

/**
 * @param user - The user.
 * @returns Whether the user can open every board.
 */
export function canSeeAllBoards(user: CurrentUser): boolean {
     return isOwner(user);
}

/**
 * Throws unless the user can open the board.
 *
 * @param db - Prisma client.
 * @param user - The user.
 * @param boardId - The board.
 */
export async function assertBoardAccess(db: Db, user: CurrentUser, boardId: string): Promise<void> {
     if (canSeeAllBoards(user)) return;
     const ids = await accessibleBoardIds(db, user.id);
     if (!ids.has(boardId)) throw notFound('Board not found');
}

/**
 * Throws unless the user can open the board of the task.
 *
 * @param db - Prisma client.
 * @param user - The user.
 * @param taskId - The task.
 * @returns The task's board id.
 */
export async function assertTaskAccess(db: Db, user: CurrentUser, taskId: string): Promise<string> {
     const task = await db.tasks.findUnique({ where: { id: taskId }, select: { board_id: true } });
     if (!task) throw notFound('Task not found');
     await assertBoardAccess(db, user, task.board_id);
     return task.board_id;
}

/**
 * Throws unless the user owns the board (or is a workspace owner).
 *
 * @param db - Prisma client.
 * @param user - The user.
 * @param boardId - The board.
 */
export async function assertBoardOwner(db: Db, user: CurrentUser, boardId: string): Promise<void> {
     if (isOwner(user)) return;
     const board = await db.boards.findUnique({ where: { id: boardId }, select: { user_id: true } });
     if (!board) throw notFound('Board not found');
     if (board.user_id !== user.id) throw forbidden();
}

/**
 * Throws unless the user is a workspace owner.
 *
 * @param user - The user.
 */
export function assertOwner(user: CurrentUser): void {
     if (!isOwner(user)) throw forbidden();
}

/**
 * Throws unless `userId` is the caller (or the caller is a workspace owner).
 * For procedures that take the acting user's id as an argument, as the old
 * client code did.
 *
 * @param user - The caller.
 * @param userId - The id the client sent.
 */
export function assertSelf(user: CurrentUser, userId: string): void {
     if (user.id !== userId && !isOwner(user)) throw forbidden();
}

/**
 * Throws unless the user has a management role (OWNER or PROJECT_MANAGER).
 *
 * @param user - The user.
 */
export function assertManager(user: CurrentUser): void {
     if (!isManager(user)) throw forbidden();
}
