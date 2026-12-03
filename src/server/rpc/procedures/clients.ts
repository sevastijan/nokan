/* eslint-disable @typescript-eslint/no-explicit-any -- row mappers take Prisma rows with varying includes */
/**
 * Client management (users with role CLIENT attached to boards) and the
 * client's own view of their boards and submissions.
 *
 * @module server/rpc/procedures/clients
 */

import type { BoardWithCounts, ClientSubmission, User } from '@/app/types/globalTypes';
import { isManager } from '@/server/auth/current-user';
import type { CurrentUser } from '@/server/auth/current-user';
import { procedure } from '../procedure';
import { badRequest, forbidden, notFound, RpcError } from '../errors';
import { serialize } from '@/server/db/serialize';
import { assertManager } from '@/server/auth/access';

/** board_clients row as the UI sees it. */
export interface BoardClientDto {
     id: string;
     board_id: string;
     client_id: string;
     client_external_id?: string | null;
     assigned_by: string | null;
     can_delete_own: boolean;
     can_edit_after_submission: boolean;
     created_at: string;
     updated_at: string;
     client?: User;
}

/**
 * A client may read their own data; managers may read anyone's.
 *
 * @param user - Caller.
 * @param clientId - Client whose data is requested.
 */
function assertSelfOrManager(user: CurrentUser, clientId: string): void {
     if (user.id !== clientId && !isManager(user)) throw forbidden();
}

export const clientProcedures = {
     getAllClients: procedure<void, User[]>(async ({ db, user }) => {
          assertManager(user);
          const rows = await db.users.findMany({ where: { role: 'CLIENT' }, orderBy: { created_at: 'desc' } });
          return serialize<User[]>('users', rows);
     }),

     assignClientToBoard: procedure<{ boardId: string; clientExternalId: string; assignedBy?: string | null; can_delete_own?: boolean; can_edit_after_submission?: boolean }, BoardClientDto>(
          async ({ db, user }, { boardId, clientExternalId, can_delete_own = true, can_edit_after_submission = true }) => {
               assertManager(user);
               const client = await db.users.findUnique({ where: { id: clientExternalId }, select: { id: true } });
               if (!client) throw notFound('Client not found');
               const existing = await db.board_clients.findUnique({ where: { board_id_client_id: { board_id: boardId, client_id: client.id } }, select: { id: true } });
               if (existing) throw new RpcError(409, 'Client is already assigned to this board');
               const row = await db.board_clients.create({
                    data: { board_id: boardId, client_id: client.id, client_external_id: clientExternalId, assigned_by: user.id, can_delete_own, can_edit_after_submission },
               });
               return serialize<BoardClientDto>('board_clients', row);
          },
     ),

     getClientBoardAssignments: procedure<string, { id: string; board_id: string }[]>(async ({ db, user }, clientId) => {
          assertSelfOrManager(user, clientId);
          return db.board_clients.findMany({ where: { client_id: clientId }, select: { id: true, board_id: true } });
     }),

     removeClientFromBoard: procedure<{ boardClientId: string }, { id: string; clientId?: string }>(async ({ db, user }, { boardClientId }) => {
          assertManager(user);
          const row = await db.board_clients.findUnique({ where: { id: boardClientId }, select: { client_id: true } });
          await db.board_clients.deleteMany({ where: { id: boardClientId } });
          return { id: boardClientId, clientId: row?.client_id };
     }),

     getClientBoards: procedure<string, string[]>(async ({ db, user }, clientId) => {
          assertSelfOrManager(user, clientId);
          const rows = await db.board_clients.findMany({ where: { client_id: clientId }, select: { board_id: true } });
          return rows.map((r) => r.board_id);
     }),

     getBoardClients: procedure<string, BoardClientDto[]>(async ({ db, user }, boardId) => {
          assertManager(user);
          const rows = await db.board_clients.findMany({ where: { board_id: boardId }, include: { client: true } });
          return rows.map((r) => ({ ...serialize<BoardClientDto>('board_clients', { ...r, client: undefined }), client: serialize<User>('users', r.client) }));
     }),

     updateClientPermissions: procedure<{ boardClientId: string; can_delete_own?: boolean; can_edit_after_submission?: boolean }, BoardClientDto>(async ({ db, user }, args) => {
          assertManager(user);
          const data: { can_delete_own?: boolean; can_edit_after_submission?: boolean } = {};
          if (args.can_delete_own !== undefined) data.can_delete_own = args.can_delete_own;
          if (args.can_edit_after_submission !== undefined) data.can_edit_after_submission = args.can_edit_after_submission;
          if (Object.keys(data).length === 0) throw badRequest('No permissions provided for update');
          const exists = await db.board_clients.count({ where: { id: args.boardClientId } });
          if (!exists) throw notFound('Assignment not found');
          const row = await db.board_clients.update({ where: { id: args.boardClientId }, data: { ...data, updated_at: new Date() } });
          return serialize<BoardClientDto>('board_clients', row);
     }),

     /** A client's submissions with task state, board title and status, newest first. */
     getClientSubmissions: procedure<string, ClientSubmission[]>(async ({ db, user }, clientId) => {
          assertSelfOrManager(user, clientId);
          const rows = await db.submissions.findMany({
               where: { client_id: clientId, tasks: { isNot: null } },
               orderBy: { created_at: 'desc' },
               include: { tasks: { include: { boards: { select: { title: true } } } } },
          });
          const statusIds = [...new Set(rows.map((r) => r.tasks?.status_id).filter((id): id is string => !!id))];
          const statuses = statusIds.length ? await db.statuses.findMany({ where: { id: { in: statusIds } }, select: { id: true, label: true, color: true } }) : [];
          const byId = new Map(statuses.map((s) => [s.id, s]));
          return rows.map((r) => {
               const t = serialize<Record<string, any>>('tasks', { ...r.tasks!, boards: undefined });
               const s = serialize<Record<string, any>>('submissions', { ...r, tasks: undefined });
               const status = t.status_id ? byId.get(t.status_id) : undefined;
               return {
                    submission_id: r.id,
                    id: t.id,
                    title: t.title || '',
                    description: t.description || '',
                    column_id: t.column_id || '',
                    board_id: t.board_id || '',
                    priority: t.priority || 'low',
                    user_id: t.user_id || null,
                    order: t.sort_order || 0,
                    sort_order: t.sort_order || 0,
                    completed: t.completed || false,
                    created_at: t.created_at || s.created_at,
                    updated_at: t.updated_at || undefined,
                    images: undefined,
                    assignee: null,
                    start_date: null,
                    end_date: null,
                    due_date: null,
                    status_id: t.status_id || null,
                    board_title: r.tasks?.boards?.title || '',
                    status: status ? { id: status.id, label: status.label, color: status.color } : null,
               } as unknown as ClientSubmission;
          });
     }),

     /** Boards a client is attached to, with task counts. */
     getClientBoardsWithDetails: procedure<string, BoardWithCounts[]>(async ({ db, user }, clientId) => {
          assertSelfOrManager(user, clientId);
          const boards = await db.boards.findMany({
               where: { board_clients: { some: { client_id: clientId } } },
               select: { id: true, title: true, created_at: true, updated_at: true, _count: { select: { tasks: true } } },
          });
          return boards.map(
               (b) =>
                    ({
                         id: b.id,
                         title: b.title,
                         created_at: b.created_at.toISOString(),
                         updated_at: b.updated_at?.toISOString(),
                         _count: { tasks: b._count.tasks, teamMembers: 0 },
                    }) as unknown as BoardWithCounts,
          );
     }),
};
