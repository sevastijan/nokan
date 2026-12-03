/**
 * Teams and users.
 *
 * @module server/rpc/procedures/teams
 */

import type { Team, TeamMember, User, UserRole } from '@/app/types/globalTypes';
import type { Db } from '@/server/db/client';
import type { Prisma } from '@/generated/prisma/client';
import type { CurrentUser } from '@/server/auth/current-user';
import { isManager } from '@/server/auth/current-user';
import { procedure } from '../procedure';
import { USER_CARD } from '../mappers';
import { badRequest, forbidden, notFound } from '../errors';
import { serialize } from '@/server/db/serialize';
import { accessibleBoardIds, assertBoardAccess, assertSelf, canSeeAllBoards } from '@/server/auth/access';

const VALID_ROLES: UserRole[] = ['OWNER', 'PROJECT_MANAGER', 'MEMBER', 'CLIENT'];
const DEFAULT_ROLE: UserRole = 'MEMBER';

/** User columns shown in team member lists. */
const MEMBER_USER = { id: true, name: true, email: true, image: true, role: true, created_at: true } as const;

const TEAM_INCLUDE = { team_members: { include: { users: { select: MEMBER_USER } } } } as const;

type TeamWithMembers = Prisma.teamsGetPayload<{ include: typeof TEAM_INCLUDE }>;

/**
 * Maps a team row with members to the Team the UI expects.
 *
 * @param t - Team with members and their users.
 * @returns Team.
 */
function toTeam(t: TeamWithMembers): Team {
     const users: TeamMember[] = t.team_members.map((m) => ({
          id: m.id,
          team_id: m.team_id,
          user_id: m.user_id,
          created_at: m.created_at?.toISOString(),
          user: {
               id: m.users.id,
               name: m.users.name ?? '',
               email: m.users.email,
               image: m.users.image ?? undefined,
               role: (m.users.role ?? undefined) as User['role'],
               created_at: m.users.created_at?.toISOString(),
          } as User,
     }));
     return { id: t.id, name: t.name, board_id: t.board_id ?? null, owner_id: t.owner_id ?? undefined, users, created_at: t.created_at?.toISOString() };
}

/**
 * Only the team owner or a manager may change a team.
 *
 * @param db - Prisma client.
 * @param user - Caller.
 * @param teamId - Team.
 * @throws 404 when the team does not exist, 403 when the caller may not change it.
 */
async function assertTeamEditor(db: Db, user: CurrentUser, teamId: string): Promise<void> {
     const team = await db.teams.findUnique({ where: { id: teamId }, select: { owner_id: true } });
     if (!team) throw notFound('Team not found');
     if (team.owner_id !== user.id && !isManager(user)) throw forbidden('Only the team owner can change this team');
}

/**
 * Boards a team may be linked to must be visible to the caller.
 *
 * @param db - Prisma client.
 * @param user - Caller.
 * @param boardIds - Boards to link.
 */
async function assertBoardsAccessible(db: Db, user: CurrentUser, boardIds: string[]): Promise<void> {
     if (boardIds.length === 0 || canSeeAllBoards(user)) return;
     const allowed = await accessibleBoardIds(db, user.id);
     if (boardIds.some((id) => !allowed.has(id))) throw notFound('Board not found');
}

export const teamProcedures = {
     addTeam: procedure<{ name: string; owner_id: string; board_id?: string; members: string[] }, Team>(async ({ db, user }, { name, owner_id, board_id, members }) => {
          if (owner_id !== user.id && !isManager(user)) throw forbidden('Cannot create a team for somebody else');
          if (board_id) await assertBoardAccess(db, user, board_id);
          const unique = Array.from(new Set([owner_id, ...members]));
          const team = await db.teams.create({
               data: { name, owner_id, board_id: board_id ?? null, team_members: { createMany: { data: unique.map((user_id) => ({ user_id })) } } },
               include: TEAM_INCLUDE,
          });
          return toTeam(team);
     }),

     deleteTeam: procedure<string, { id: string }>(async ({ db, user }, teamId) => {
          await assertTeamEditor(db, user, teamId);
          await db.$transaction([db.team_members.deleteMany({ where: { team_id: teamId } }), db.teams.delete({ where: { id: teamId } })]);
          return { id: teamId };
     }),

     /** Teams owned by a user. */
     getTeams: procedure<string, Team[]>(async ({ db, user }, ownerId) => {
          if (ownerId !== user.id && !isManager(user)) throw forbidden('Forbidden');
          const teams = await db.teams.findMany({ where: { owner_id: ownerId }, include: TEAM_INCLUDE });
          return teams.map(toTeam);
     }),

     /** Teams the user owns or belongs to. */
     getMyTeams: procedure<string, Team[]>(async ({ db, user }, userId) => {
          assertSelf(user, userId);
          const teams = await db.teams.findMany({ where: { OR: [{ owner_id: userId }, { team_members: { some: { user_id: userId } } }] }, include: TEAM_INCLUDE });
          return teams.map(toTeam);
     }),

     /** Distinct members of the teams attached to a board. */
     getTeamMembersByBoardId: procedure<string, User[]>(async ({ db, user }, boardId) => {
          await assertBoardAccess(db, user, boardId);
          const rows = await db.team_members.findMany({
               where: { teams: { board_id: boardId } },
               select: { users: { select: { ...USER_CARD, role: true, created_at: true } } },
          });
          const map = new Map<string, User>();
          for (const { users: u } of rows) {
               if (map.has(u.id)) continue;
               map.set(u.id, {
                    id: u.id,
                    name: u.name ?? '',
                    email: u.email,
                    image: u.image ?? undefined,
                    custom_name: u.custom_name ?? undefined,
                    custom_image: u.custom_image ?? undefined,
                    role: (u.role ?? undefined) as User['role'],
                    created_at: u.created_at?.toISOString(),
               } as User);
          }
          return Array.from(map.values());
     }),

     /** Renames or relinks a team and replaces its members (the owner always stays). */
     updateTeam: procedure<{ id: string; name?: string; board_id?: string; members: string[]; owner_id: string }, Team>(async ({ db, user }, { id, name, board_id, members, owner_id }) => {
          await assertTeamEditor(db, user, id);
          if (board_id) await assertBoardAccess(db, user, board_id);
          const unique = Array.from(new Set([owner_id, ...members]));
          const existing = await db.team_members.findMany({ where: { team_id: id }, select: { user_id: true } });
          const existingIds = existing.map((m) => m.user_id);
          const toAdd = unique.filter((uid) => !existingIds.includes(uid));
          const data: { name?: string; board_id?: string } = {};
          if (name !== undefined) data.name = name;
          if (board_id !== undefined) data.board_id = board_id;
          const [, , team] = await db.$transaction([
               db.team_members.deleteMany({ where: { team_id: id, user_id: { notIn: unique } } }),
               db.team_members.createMany({ data: toAdd.map((user_id) => ({ team_id: id, user_id })) }),
               db.teams.update({ where: { id }, data, include: TEAM_INCLUDE }),
          ]);
          return toTeam(team);
     }),

     /** Replaces the set of boards linked to a team. */
     updateTeamBoards: procedure<{ teamId: string; boardIds: string[] }, { teamId: string; boardIds: string[] }>(async ({ db, user }, { teamId, boardIds }) => {
          await assertTeamEditor(db, user, teamId);
          await assertBoardsAccessible(db, user, boardIds);
          await db.$transaction([db.team_boards.deleteMany({ where: { team_id: teamId } }), db.team_boards.createMany({ data: boardIds.map((board_id) => ({ team_id: teamId, board_id })) })]);
          return { teamId, boardIds };
     }),
};

export const userProcedures = {
     /** The signed-in user's row. The session argument is ignored: the server knows who is calling. */
     getCurrentUser: procedure<unknown, User>(async ({ db, user }) => {
          const row = await db.users.findUnique({ where: { id: user.id } });
          if (!row) throw notFound('User not found');
          return serialize<User>('users', row);
     }),

     /** Role of a user by e-mail; MEMBER when unknown (same fallback as before). */
     getUserRole: procedure<string, UserRole>(async ({ db }, email) => {
          const trimmed = email?.trim();
          if (!trimmed) return DEFAULT_ROLE;
          const row = await db.users.findUnique({ where: { email: trimmed }, select: { role: true } });
          const role = row?.role as UserRole | null | undefined;
          return role && VALID_ROLES.includes(role) ? role : DEFAULT_ROLE;
     }),

     getAllUsers: procedure<void, User[]>(async ({ db }) => {
          const rows = await db.users.findMany({ select: { ...USER_CARD, role: true } });
          return rows.map(
               (u) =>
                    ({
                         id: u.id,
                         name: u.name,
                         email: u.email,
                         image: u.image || undefined,
                         custom_name: u.custom_name || undefined,
                         custom_image: u.custom_image || undefined,
                         role: u.role && VALID_ROLES.includes(u.role as UserRole) ? u.role : undefined,
                    }) as User,
          );
     }),

     /** Sets the caller's own display name and/or avatar. */
     updateUser: procedure<{ userId: string; updates: { custom_name?: string | null; custom_image?: string | null } }, User>(async ({ db, user }, { userId, updates }) => {
          assertSelf(user, userId);
          if (updates.custom_name === undefined && updates.custom_image === undefined) throw badRequest('At least one field must be provided for update');
          const data: { custom_name?: string | null; custom_image?: string | null } = {};
          if (updates.custom_name !== undefined) data.custom_name = updates.custom_name?.trim() || null;
          if (updates.custom_image !== undefined) data.custom_image = updates.custom_image || null;
          const row = await db.users.update({ where: { id: userId }, data });
          return serialize<User>('users', row);
     }),
};
