import type { Board, Column, Task, User } from '@/app/types/globalTypes';
import type { BoardWithCounts } from '@/app/store/endpoints/boardEndpoints';
import { procedure } from '../procedure';
import { createBoardWithTeam } from '@/server/services/boards';
import { USER_CARD, toUser, collaboratorsOf } from '../mappers';
import { badRequest, notFound, RpcError } from '../errors';
import { serialize } from '@/server/db/serialize';
import { assertBoardAccess, assertBoardOwner, assertManager, assertSelf } from '@/server/auth/access';
import type { Db } from '@/server/db/client';
import { isManager } from '@/server/auth/current-user';
import { formatTaskKey, normalizeBoardKey } from '@/lib/task-key';

/** User columns the board views show. */

/**
 * Board fields shared by the list views (no columns, no statuses).
 *
 * @param b - Board row.
 * @param owner - Owner's name and e-mail, when loaded.
 * @returns Board in the shape the UI expects.
 */
export function boardSummary(b: { id: string; title: string | null; key?: string; user_id: string | null; created_at: Date; updated_at: Date | null }, owner?: { name: string | null; email: string } | null): Board {
     const s = serialize<{ id: string; title: string; key?: string; user_id: string; created_at: string; updated_at: string }>('boards', b);
     return {
          id: s.id,
          title: s.title,
          key: s.key,
          user_id: s.user_id,
          ownerName: owner?.name ?? undefined,
          ownerEmail: owner?.email ?? undefined,
          columns: [],
          statuses: [],
          created_at: s.created_at,
          updated_at: s.updated_at,
     } as Board;
}

/**
 * Counts members of all teams attached to a board (teams.board_id).
 *
 * @param db - Prisma client.
 * @param boardId - Board.
 * @returns Number of team_members rows.
 */
async function countBoardMembers(db: Db, boardId: string): Promise<number> {
     return db.team_members.count({ where: { teams: { board_id: boardId } } });
}

/**
 * Finds the board's team (the first team whose board_id is the board).
 *
 * @param db - Prisma client.
 * @param boardId - Board.
 * @returns Team id or null.
 */
async function findBoardTeam(db: Db, boardId: string): Promise<string | null> {
     const team = await db.teams.findFirst({ where: { board_id: boardId }, select: { id: true }, orderBy: { created_at: 'asc' } });
     return team?.id ?? null;
}

export const boardProcedures = {
     /** Creates a board, its team and team memberships for the creator and members. */
     addBoard: procedure<{ title: string; user_id: string; memberIds?: string[] }, Board>(async ({ db, user }, { title, user_id, memberIds = [] }) => {
          assertSelf(user, user_id);
          const board = await db.$transaction((tx) => createBoardWithTeam(tx, { title, userId: user_id, memberIds }));
          return boardSummary(board);
     }),

     /** Board with owner, statuses and columns holding their tasks. */
     getBoard: procedure<string, Board>(async ({ db, user }, boardId) => {
          if (!boardId || boardId.trim() === '') throw badRequest('Brak ID boarda w zapytaniu');
          await assertBoardAccess(db, user, boardId);

          const raw = await db.boards.findUnique({
               where: { id: boardId },
               include: {
                    users: { select: { id: true, name: true, email: true } },
                    statuses: { select: { id: true, label: true, color: true }, orderBy: { order_index: 'asc' } },
                    columns: {
                         orderBy: { order: 'asc' },
                         include: {
                              tasks_by_column: {
                                   orderBy: { sort_order: 'asc' },
                                   include: {
                                        user: { select: USER_CARD },
                                        task_collaborators: { select: { id: true, user_id: true, users: { select: USER_CARD } } },
                                        _count: { select: { task_comments: true } },
                                   },
                              },
                         },
                    },
               },
          });
          if (!raw) throw notFound('Board nie został znaleziony');

          const board = boardSummary(raw, raw.users);
          board.statuses = raw.statuses;
          board.columns = raw.columns.map((c) => {
               const tasks: Task[] = c.tasks_by_column.map((t) => {
                    const s = serialize<Record<string, unknown>>('tasks', { ...t, user: undefined, task_collaborators: undefined, _count: undefined });
                    return {
                         id: t.id,
                         key: formatTaskKey(raw.key, t.number),
                         title: t.title,
                         description: t.description,
                         column_id: t.column_id,
                         board_id: t.board_id,
                         priority: t.priority,
                         user_id: t.user_id,
                         order: t.sort_order ?? 0,
                         sort_order: t.sort_order ?? 0,
                         completed: t.completed,
                         created_at: s.created_at,
                         updated_at: s.updated_at,
                         images: null,
                         assignee: t.user ? toUser(t.user) : undefined,
                         collaborators: collaboratorsOf(t.task_collaborators),
                         start_date: s.start_date,
                         end_date: s.end_date,
                         due_date: s.due_date,
                         status_id: t.status_id || null,
                         type: (t.type ?? 'task') as Task['type'],
                         parent_id: t.parent_id ?? null,
                         is_recurring: t.is_recurring ?? undefined,
                         comment_count: t._count.task_comments,
                         agent_autonomy: t.agent_autonomy ?? null,
                         agent_output_url: t.agent_output_url ?? null,
                         estimate_hours: t.estimate_hours === null ? null : Number(t.estimate_hours),
                    } as unknown as Task;
               });
               return { id: c.id, boardId: c.board_id, title: c.title, order: c.order, tasks } as Column;
          });
          return board;
     }),

     /** Boards the user owns or reaches through a team, with counts. */
     getMyBoards: procedure<string, BoardWithCounts[]>(async ({ db, user }, userId) => {
          assertSelf(user, userId);
          const owner = { select: { name: true, email: true } } as const;
          const owned = await db.boards.findMany({ where: { user_id: userId }, include: { users: owner } });

          const memberships = await db.team_members.findMany({ where: { user_id: userId }, select: { teams: { select: { board_id: true } } } });
          const teamBoardIds = Array.from(new Set(memberships.map((m) => m.teams.board_id).filter((id): id is string => !!id)));
          const viaTeams = teamBoardIds.length ? await db.boards.findMany({ where: { id: { in: teamBoardIds } }, include: { users: owner } }) : [];

          const unique = new Map<string, Board>();
          for (const b of [...owned, ...viaTeams]) unique.set(b.id, boardSummary(b, b.users));

          return Promise.all(
               Array.from(unique.values()).map(async (b) => {
                    const [tasks, completedTasks, teamMembers] = await Promise.all([
                         db.tasks.count({ where: { board_id: b.id } }),
                         db.tasks.count({ where: { board_id: b.id, completed: true } }),
                         countBoardMembers(db, b.id),
                    ]);
                    return { ...b, _count: { tasks, teamMembers, completedTasks } };
               }),
          );
     }),

     /** Deletes a board with its teams, notes, tasks, columns and statuses. Owner only. */
     removeBoard: procedure<{ boardId: string }, { id: string }>(async ({ db, user }, { boardId }) => {
          await assertBoardOwner(db, user, boardId);
          await db.$transaction(async (tx) => {
               const teams = await tx.teams.findMany({ where: { board_id: boardId }, select: { id: true } });
               const teamIds = teams.map((t) => t.id);
               if (teamIds.length) {
                    await tx.team_members.deleteMany({ where: { team_id: { in: teamIds } } });
                    await tx.teams.deleteMany({ where: { id: { in: teamIds } } });
               }
               await tx.board_notes.deleteMany({ where: { board_id: boardId } });
               await tx.tasks.deleteMany({ where: { board_id: boardId } });
               await tx.columns.deleteMany({ where: { board_id: boardId } });
               await tx.statuses.deleteMany({ where: { board_id: boardId } });
               await tx.boards.delete({ where: { id: boardId } });
          });
          return { id: boardId };
     }),

     updateBoardTitle: procedure<{ boardId: string; title: string }, { id: string; title: string }>(async ({ db, user }, { boardId, title }) => {
          await assertBoardAccess(db, user, boardId);
          await db.boards.update({ where: { id: boardId }, data: { title } });
          return { id: boardId, title };
     }),

     /**
      * Changes the board key used in task keys (board owner or a management role,
      * as for API tokens). Existing task numbers stay, so `OLD-12` becomes `NEW-12`.
      */
     updateBoardKey: procedure<{ boardId: string; key: string }, { id: string; key: string }>(async ({ db, user }, { boardId, key }) => {
          if (isManager(user)) await assertBoardAccess(db, user, boardId);
          else await assertBoardOwner(db, user, boardId);
          const normalized = normalizeBoardKey(key);
          if (!normalized) throw badRequest('Klucz: 2-5 znaków, litery A-Z i cyfry, zaczyna się literą');
          const taken = await db.boards.findFirst({ where: { key: normalized, NOT: { id: boardId } }, select: { id: true } });
          if (taken) throw new RpcError(409, `Klucz ${normalized} jest już zajęty`);
          await db.boards.update({ where: { id: boardId }, data: { key: normalized } });
          return { id: boardId, key: normalized };
     }),

     /** Adds a user to the board's team, creating the team when missing. Idempotent. */
     addMemberToBoard: procedure<{ boardId: string; userId: string }, { success: boolean }>(async ({ db, user }, { boardId, userId }) => {
          await assertBoardAccess(db, user, boardId);
          let teamId = await findBoardTeam(db, boardId);
          if (!teamId) {
               const board = await db.boards.findUnique({ where: { id: boardId }, select: { title: true } });
               if (!board) throw notFound('Board not found');
               teamId = (await db.teams.create({ data: { board_id: boardId, name: board.title || 'Team' }, select: { id: true } })).id;
          }
          const exists = await db.team_members.findFirst({ where: { team_id: teamId, user_id: userId }, select: { id: true } });
          if (!exists) await db.team_members.create({ data: { team_id: teamId, user_id: userId } });
          return { success: true };
     }),

     /** Members of the board's team. */
     getBoardMembers: procedure<string, User[]>(async ({ db, user }, boardId) => {
          await assertBoardAccess(db, user, boardId);
          const teamId = await findBoardTeam(db, boardId);
          if (!teamId) return [];
          const rows = await db.team_members.findMany({ where: { team_id: teamId }, select: { users: { select: USER_CARD } } });
          return rows.map((r) => ({ ...toUser(r.users), name: r.users.name, email: r.users.email, role: undefined, created_at: undefined }) as User);
     }),

     /**
      * Removes a user from the board's team. Removing somebody else needs the
      * same rights as the members menu: board owner or a management role; any
      * member may leave the board. Every removal is logged, since losing a
      * membership silently hides the board from that person.
      */
     removeMemberFromBoard: procedure<{ boardId: string; userId: string }, { success: boolean }>(async ({ db, user }, { boardId, userId }) => {
          await assertBoardAccess(db, user, boardId);
          if (userId !== user.id && !isManager(user)) await assertBoardOwner(db, user, boardId);
          const teamId = await findBoardTeam(db, boardId);
          if (!teamId) return { success: true };
          const { count } = await db.team_members.deleteMany({ where: { team_id: teamId, user_id: userId } });
          if (count) console.info(JSON.stringify({ event: 'board_member_removed', boardId, userId, by: user.id, at: new Date().toISOString() }));
          return { success: true };
     }),

     /** Every board, newest first, with task and member counts. Management roles only. */
     getAllBoards: procedure<void, BoardWithCounts[]>(async ({ db, user }) => {
          assertManager(user);
          const boards = await db.boards.findMany({ orderBy: { created_at: 'desc' } });
          return Promise.all(
               boards.map(async (b) => {
                    const [tasks, teamMembers] = await Promise.all([db.tasks.count({ where: { board_id: b.id } }), countBoardMembers(db, b.id)]);
                    return { ...boardSummary(b), _count: { tasks, teamMembers } };
               }),
          );
     }),

     /** The user's favourite boards in favourite order. */
     getFavoriteBoards: procedure<string, BoardWithCounts[]>(async ({ db, user }, userId) => {
          assertSelf(user, userId);
          const favs = await db.board_favorites.findMany({ where: { user_id: userId }, orderBy: { created_at: 'asc' }, include: { boards: true } });
          return favs.map((f) => ({ ...boardSummary(f.boards), _count: { tasks: 0, teamMembers: 0 } }));
     }),

     /** Reorders favourites by rewriting created_at (earliest first), as before. */
     reorderFavoriteBoards: procedure<{ userId: string; boardIds: string[] }, { success: boolean }>(async ({ db, user }, { userId, boardIds }) => {
          assertSelf(user, userId);
          await db.$transaction(
               boardIds.map((boardId, i) => db.board_favorites.updateMany({ where: { user_id: userId, board_id: boardId }, data: { created_at: new Date(Date.UTC(2020, 0, 1, 0, 0, i)) } })),
          );
          return { success: true };
     }),

     toggleBoardFavorite: procedure<{ boardId: string; userId: string }, { isFavorite: boolean }>(async ({ db, user }, { boardId, userId }) => {
          assertSelf(user, userId);
          const removed = await db.board_favorites.deleteMany({ where: { board_id: boardId, user_id: userId } });
          if (removed.count > 0) return { isFavorite: false };
          await assertBoardAccess(db, user, boardId);
          await db.board_favorites.create({ data: { board_id: boardId, user_id: userId } });
          return { isFavorite: true };
     }),

     getBoardNotes: procedure<string, { id: string; board_id: string; content: { html: string }; created_at: string; updated_at: string } | null>(async ({ db, user }, boardId) => {
          await assertBoardAccess(db, user, boardId);
          const notes = await db.board_notes.findUnique({ where: { board_id: boardId } });
          return notes ? serialize('board_notes', notes) : null;
     }),

     saveBoardNotes: procedure<{ boardId: string; content: { html: string } }, { success: boolean }>(async ({ db, user }, { boardId, content }) => {
          await assertBoardAccess(db, user, boardId);
          await db.board_notes.upsert({
               where: { board_id: boardId },
               update: { content, updated_at: new Date() },
               create: { board_id: boardId, content },
          });
          return { success: true };
     }),

     getBoardOrder: procedure<string, string[]>(async ({ db, user }, userId) => {
          assertSelf(user, userId);
          const row = await db.board_order.findUnique({ where: { user_id: userId }, select: { board_ids: true } });
          return row?.board_ids ?? [];
     }),

     saveBoardOrder: procedure<{ userId: string; boardIds: string[] }, null>(async ({ db, user }, { userId, boardIds }) => {
          assertSelf(user, userId);
          await db.board_order.upsert({
               where: { user_id: userId },
               update: { board_ids: boardIds, updated_at: new Date() },
               create: { user_id: userId, board_ids: boardIds },
          });
          return null;
     }),
};
