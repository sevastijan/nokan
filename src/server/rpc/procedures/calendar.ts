/* eslint-disable @typescript-eslint/no-explicit-any -- row mappers take Prisma rows with varying includes */
/**
 * Calendar view: the user's boards, columns, dated tasks and board team members.
 * Names are prefixed with `calendar` because the calendar has its own RTK API slice.
 *
 * @module server/rpc/procedures/calendar
 */

import type { Board, Column, User } from '@/app/types/globalTypes';
import type { CalendarTask } from '@/app/store/slices/calendarApiSlice';
import { procedure } from '../procedure';
import { serialize, dateOnly } from '@/server/db/serialize';
import { accessibleBoardIds, assertBoardAccess, assertSelf } from '@/server/auth/access';

export const calendarProcedures = {
     /** Boards the user can open (owned, via a team, or as a client). */
     calendarGetUserBoards: procedure<string, Board[]>(async ({ db, user }, userId) => {
          if (!userId) return [];
          assertSelf(user, userId);
          const ids = await accessibleBoardIds(db, userId);
          const rows = await db.boards.findMany({ where: { id: { in: [...ids] } }, select: { id: true, title: true } });
          return rows as unknown as Board[];
     }),

     calendarGetColumnsByBoardId: procedure<string, Column[]>(async ({ db, user }, boardId) => {
          if (!boardId) return [];
          await assertBoardAccess(db, user, boardId);
          const cols = await db.columns.findMany({ where: { board_id: boardId }, orderBy: { order: 'asc' }, select: { id: true, title: true, board_id: true, order: true } });
          return cols.map((c) => ({ id: c.id, boardId: c.board_id, title: c.title, order: c.order, tasks: [] }) as unknown as Column);
     }),

     /** Tasks on the given boards whose start..end range overlaps [start, end] (open-ended tasks count). */
     calendarGetTasksByBoardsAndDate: procedure<{ boardIds: string[]; start: string; end: string }, CalendarTask[]>(async ({ db, user }, { boardIds, start, end }) => {
          if (!boardIds.length) return [];
          const allowed = await accessibleBoardIds(db, user.id);
          const ids = user.role === 'OWNER' ? boardIds : boardIds.filter((id) => allowed.has(id));
          if (!ids.length) return [];
          const from = dateOnly(start)!;
          const to = dateOnly(end)!;
          const rows = await db.tasks.findMany({
               where: { board_id: { in: ids }, start_date: { lte: to }, OR: [{ end_date: { gte: from } }, { end_date: null }] },
               include: {
                    user: { select: { id: true, name: true, email: true, image: true } },
                    boards: { select: { id: true, title: true } },
                    priority_ref: { select: { id: true, label: true, color: true } },
               },
          });
          return rows.map((t) => {
               const s = serialize<Record<string, any>>('tasks', { ...t, user: undefined, boards: undefined, priority_ref: undefined });
               return {
                    ...s,
                    assignee: t.user ? ({ ...t.user, name: t.user.name ?? '' } as User) : null,
                    board_title: t.boards?.title ?? null,
                    priority_label: t.priority_ref?.label ?? null,
                    priority_color: t.priority_ref?.color ?? null,
               } as CalendarTask;
          });
     }),

     /** Distinct members of teams linked to the board through team_boards. */
     calendarGetTeamMembersByBoardId: procedure<string, User[]>(async ({ db, user }, boardId) => {
          if (!boardId) return [];
          await assertBoardAccess(db, user, boardId);
          const rows = await db.team_members.findMany({
               where: { teams: { team_boards: { some: { board_id: boardId } } } },
               select: { users: { select: { id: true, name: true, email: true, image: true } } },
          });
          const map = new Map<string, User>();
          for (const { users: u } of rows) if (!map.has(u.id)) map.set(u.id, { id: u.id, name: u.name ?? '', email: u.email, image: u.image ?? undefined } as User);
          return [...map.values()];
     }),
};
