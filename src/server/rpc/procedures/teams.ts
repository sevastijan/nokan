/**
 * Board members and users. A board's members are the members of its own team
 * (teams.board_id); standalone teams were removed.
 *
 * @module server/rpc/procedures/teams
 */

import type { User, UserRole } from '@/app/types/globalTypes';
import { procedure } from '../procedure';
import { USER_CARD } from '../mappers';
import { badRequest, notFound } from '../errors';
import { serialize } from '@/server/db/serialize';
import { assertBoardAccess, assertSelf } from '@/server/auth/access';

const VALID_ROLES: UserRole[] = ['OWNER', 'PROJECT_MANAGER', 'MEMBER', 'TESTER'];
const DEFAULT_ROLE: UserRole = 'MEMBER';

export const teamProcedures = {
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
};

export const userProcedures = {
     /** The signed-in user's row. The session argument is ignored: the server knows who is calling. */
     getCurrentUser: procedure<unknown, User>(async ({ db, user }) => {
          const row = await db.users.findUnique({ where: { id: user.id } });
          if (!row) throw notFound('User not found');
          return serialize<User>('users', row);
     }, { tester: true }),

     /** Role of a user by e-mail; MEMBER when unknown (same fallback as before). */
     getUserRole: procedure<string, UserRole>(async ({ db }, email) => {
          const trimmed = email?.trim();
          if (!trimmed) return DEFAULT_ROLE;
          const row = await db.users.findUnique({ where: { email: trimmed }, select: { role: true } });
          const role = row?.role as UserRole | null | undefined;
          return role && VALID_ROLES.includes(role) ? role : DEFAULT_ROLE;
     }),

     /** Everybody who can be picked as a member; outside testers are not. */
     getAllUsers: procedure<void, User[]>(async ({ db }) => {
          const rows = await db.users.findMany({ where: { OR: [{ role: null }, { role: { not: 'TESTER' } }] }, select: { ...USER_CARD, role: true } });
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
