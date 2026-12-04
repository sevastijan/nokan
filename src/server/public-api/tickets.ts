/**
 * Public API operations on one board's tickets (top-level tasks), their
 * comments and attachments. Every operation is scoped to the board of the
 * token; a ticket of another board is reported as missing.
 *
 * @module server/public-api/tickets
 */

import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { Db } from '@/server/db/client';
import type { Prisma } from '@/generated/prisma/client';
import { RpcError, badRequest, notFound } from '@/server/rpc/errors';
import type { FileStorage } from '@/server/storage/storage';
import { completionForMove } from '@/server/tasks/completion';
import { notifySlackSafely } from '@/app/lib/slack/sendSlackNotification';
import { findTicketIdByExternalRef, parseExternalRef, UNIQUE_VIOLATION } from '@/app/lib/public-api/external-ref';
import type {
     CreateCommentInput,
     CreateTicketInput,
     PublicApiContext,
     PublicApiResponse,
     PublicBoardInfo,
     PublicComment,
     PublicTicket,
     PublicTicketDetail,
     UpdateTicketInput,
} from '@/app/lib/public-api/types';
import type { PublicResult } from './handler';

/** Columns of a ticket. */
const TICKET_SELECT = {
     id: true,
     title: true,
     description: true,
     priority: true,
     column_id: true,
     status_id: true,
     completed: true,
     created_at: true,
     updated_at: true,
     external_source: true,
     external_id: true,
} satisfies Prisma.tasksSelect;

type TicketRow = Prisma.tasksGetPayload<{ select: typeof TICKET_SELECT }>;

/** Attachment as returned by the API. */
interface PublicAttachment {
     id: string;
     file_name: string;
     file_size: number;
     mime_type: string;
     created_at: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Largest attachment accepted, in bytes. */
export const MAX_TICKET_FILE_BYTES = 10 * 1024 * 1024;

/**
 * @param row - Ticket row
 * @returns Ticket as the API sends it
 */
function toTicket(row: TicketRow): PublicTicket {
     return {
          id: row.id,
          title: row.title ?? '',
          description: row.description,
          priority: row.priority as string,
          column_id: row.column_id,
          status_id: row.status_id,
          completed: row.completed,
          created_at: row.created_at.toISOString(),
          updated_at: row.updated_at.toISOString(),
          external_source: row.external_source,
          external_id: row.external_id,
     };
}

/**
 * @param c - Comment row with its author
 * @returns Author shown by the API: the sender's e-mail for API comments, else the user's name
 */
function commentAuthor(c: { source: string | null; author_email: string | null; users: { name: string | null } | null }): { name: string } | undefined {
     const name = c.source === 'api' && c.author_email ? c.author_email : (c.users?.name ?? undefined);
     return name ? { name } : undefined;
}

/**
 * @param a - Attachment row
 * @returns Attachment as the API sends it
 */
function toAttachment(a: { id: string; file_name: string; file_size: number | null; mime_type: string | null; created_at: Date }): PublicAttachment {
     return { id: a.id, file_name: a.file_name, file_size: a.file_size ?? 0, mime_type: a.mime_type ?? 'application/octet-stream', created_at: a.created_at.toISOString() };
}

/**
 * @param db - Prisma client
 * @param boardId - Token's board
 * @returns The ticket's title, column and completion state
 * @returns The ticket's title
 * @throws RpcError 404 when the ticket is not on the board
 */
async function requireTicket(db: Db, boardId: string, ticketId: string): Promise<{ id: string; title: string; column_id: string; type: string | null; completed: boolean }> {
     if (!UUID.test(ticketId)) throw notFound('Ticket not found');
     const row = await db.tasks.findFirst({ where: { id: ticketId, board_id: boardId }, select: { id: true, title: true, column_id: true, type: true, completed: true } });
     if (!row) throw notFound('Ticket not found');
     return { id: row.id, title: row.title ?? '', column_id: row.column_id, type: row.type, completed: row.completed };
}

/**
 * @param db - Prisma client
 * @param boardId - Board
 * @param columnId - Column id from the request
 * @throws RpcError 400 when the column is not on the board
 */
async function assertColumn(db: Db, boardId: string, columnId: string): Promise<void> {
     const ok = UUID.test(columnId) && (await db.columns.findFirst({ where: { id: columnId, board_id: boardId }, select: { id: true } }));
     if (!ok) throw badRequest('Column not found in this board');
}

/**
 * @param db - Prisma client
 * @param boardId - Board
 * @param statusId - Status id from the request
 * @throws RpcError 400 when the status is not on the board
 */
async function assertStatus(db: Db, boardId: string, statusId: string): Promise<void> {
     const ok = UUID.test(statusId) && (await db.statuses.findFirst({ where: { id: statusId, board_id: boardId }, select: { id: true } }));
     if (!ok) throw badRequest('Status not found in this board');
}

/**
 * Resolves a priority given by label (case-insensitive) or id.
 *
 * @param db - Prisma client
 * @param priority - Label or id
 * @returns Priority id, or null when unknown
 */
async function resolvePriority(db: Db, priority: string): Promise<string | null> {
     const byLabel = await db.priorities.findFirst({ where: { label: { equals: priority, mode: 'insensitive' } }, select: { id: true } });
     if (byLabel) return byLabel.id;
     const byId = await db.priorities.findUnique({ where: { id: priority }, select: { id: true } });
     return byId?.id ?? null;
}

/**
 * GET /api/public/board: board, columns, statuses, priorities and the token's permissions.
 *
 * @param db - Prisma client
 * @param api - Token context
 * @returns Board info
 */
export async function getBoardInfo(db: Db, api: PublicApiContext): Promise<PublicResult> {
     const board = await db.boards.findUnique({ where: { id: api.boardId }, select: { id: true, title: true, created_at: true, updated_at: true } });
     if (!board) throw notFound('Board not found');
     const [columns, statuses, priorities] = await Promise.all([
          db.columns.findMany({ where: { board_id: api.boardId }, select: { id: true, title: true, order: true }, orderBy: { order: 'asc' } }),
          db.statuses.findMany({ where: { board_id: api.boardId }, select: { id: true, label: true, color: true }, orderBy: { order_index: 'asc' } }),
          db.priorities.findMany({ select: { id: true, label: true, color: true }, orderBy: { created_at: 'asc' } }),
     ]);
     const body: PublicApiResponse<PublicBoardInfo> = {
          data: {
               id: board.id,
               title: board.title ?? '',
               columns: columns.map((c) => ({ id: c.id, title: c.title ?? '', order: c.order ?? 0 })),
               statuses,
               priorities,
               permissions: api.permissions,
               created_at: board.created_at.toISOString(),
               updated_at: (board.updated_at ?? board.created_at).toISOString(),
          },
     };
     return { body };
}

/**
 * GET /api/public/tickets: paginated top-level tickets, newest first.
 *
 * @param db - Prisma client
 * @param boardId - Token's board
 * @param params - Query string
 * @returns Tickets with pagination meta
 */
export async function listTickets(db: Db, boardId: string, params: URLSearchParams): Promise<PublicResult> {
     const page = Math.max(1, parseInt(params.get('page') || '1', 10) || 1);
     const limit = Math.min(100, Math.max(1, parseInt(params.get('limit') || '50', 10) || 50));

     const where: Prisma.tasksWhereInput = { board_id: boardId, parent_id: null };
     const columnId = params.get('column_id');
     const statusId = params.get('status_id');
     const completed = params.get('completed');
     if (columnId) where.column_id = UUID.test(columnId) ? columnId : '00000000-0000-0000-0000-000000000000';
     if (statusId) where.status_id = UUID.test(statusId) ? statusId : '00000000-0000-0000-0000-000000000000';
     if (params.get('external_source')) where.external_source = params.get('external_source');
     if (params.get('external_id')) where.external_id = params.get('external_id');
     if (completed !== null) where.completed = completed === 'true';

     const [rows, total, statuses] = await Promise.all([
          db.tasks.findMany({
               where,
               select: { ...TICKET_SELECT, column: { select: { id: true, title: true } } },
               orderBy: { created_at: 'desc' },
               skip: (page - 1) * limit,
               take: limit,
          }),
          db.tasks.count({ where }),
          db.statuses.findMany({ where: { board_id: boardId }, select: { id: true, label: true, color: true } }),
     ]);
     const statusMap = new Map(statuses.map((s) => [s.id, s]));

     const body: PublicApiResponse<PublicTicket[]> = {
          data: rows.map(({ column, ...row }) => ({
               ...toTicket(row),
               column: column ? { id: column.id, title: column.title ?? '' } : undefined,
               status: row.status_id ? (statusMap.get(row.status_id) ?? null) : null,
          })),
          meta: { pagination: { page, limit, total, total_pages: Math.ceil(total / limit) } },
     };
     return { body };
}

/**
 * @param db - Prisma client
 * @param ticketId - Existing ticket
 * @returns 200 with the ticket and meta.idempotent_replay = true
 */
async function replayExistingTicket(db: Db, ticketId: string): Promise<PublicResult> {
     const row = await db.tasks.findUniqueOrThrow({ where: { id: ticketId }, select: TICKET_SELECT });
     const body: PublicApiResponse<PublicTicket> = { data: toTicket(row), meta: { idempotent_replay: true } };
     return { status: 200, body };
}

/**
 * POST /api/public/tickets: creates a ticket at the end of a column (default:
 * the first). A known external reference returns the existing ticket.
 *
 * @param db - Prisma client
 * @param boardId - Token's board
 * @param input - Request body
 * @returns 201 with the ticket, or 200 for an idempotent replay
 */
export async function createTicket(db: Db, boardId: string, input: Partial<CreateTicketInput>): Promise<PublicResult> {
     const title = typeof input.title === 'string' ? input.title.trim() : '';
     if (!title) throw badRequest('title is required and must be non-empty string');
     const externalRef = parseExternalRef(input.external_source, input.external_id);
     if (!externalRef.ok) throw badRequest(externalRef.error);

     if (externalRef.ref) {
          const existingId = await findTicketIdByExternalRef(db, boardId, externalRef.ref);
          if (existingId) return replayExistingTicket(db, existingId);
     }

     let columnId: string;
     if (input.column_id) {
          await assertColumn(db, boardId, String(input.column_id));
          columnId = String(input.column_id);
     } else {
          const first = await db.columns.findFirst({ where: { board_id: boardId }, orderBy: { order: 'asc' }, select: { id: true } });
          if (!first) throw badRequest('No columns found in this board');
          columnId = first.id;
     }

     let statusId: string | null = null;
     if (input.status_id) {
          await assertStatus(db, boardId, String(input.status_id));
          statusId = String(input.status_id);
     } else {
          statusId = (await db.statuses.findFirst({ where: { board_id: boardId }, orderBy: { order_index: 'asc' }, select: { id: true } }))?.id ?? null;
     }

     const priorityId = typeof input.priority === 'string' && input.priority ? await resolvePriority(db, input.priority) : null;
     const max = await db.tasks.aggregate({ where: { column_id: columnId }, _max: { sort_order: true } });

     let row: TicketRow;
     try {
          row = await db.tasks.create({
               data: {
                    title,
                    description: typeof input.description === 'string' ? input.description : '',
                    priority: priorityId,
                    column_id: columnId,
                    board_id: boardId,
                    status_id: statusId,
                    completed: false,
                    sort_order: (max._max.sort_order ?? -1) + 1,
                    type: 'task',
                    external_source: externalRef.ref?.source ?? null,
                    external_id: externalRef.ref?.id ?? null,
               },
               select: TICKET_SELECT,
          });
     } catch (err) {
          // A concurrent request with the same external reference won the race
          if ((err as { code?: string }).code === UNIQUE_VIOLATION && externalRef.ref) {
               const existingId = await findTicketIdByExternalRef(db, boardId, externalRef.ref);
               if (existingId) return replayExistingTicket(db, existingId);
          }
          throw err;
     }

     await notifySlackSafely(db, { boardId, taskId: row.id, taskTitle: title, changeType: 'task_created', changedBy: 'API', details: 'utworzył(a) zadanie (przez API)' });
     const body: PublicApiResponse<PublicTicket> = { data: toTicket(row) };
     return { status: 201, body };
}

/**
 * GET /api/public/tickets/:id: ticket with column, status, comments (newest first) and attachments.
 *
 * @param db - Prisma client
 * @param boardId - Token's board
 * @param ticketId - Ticket id
 * @returns Ticket detail
 */
export async function getTicket(db: Db, boardId: string, ticketId: string): Promise<PublicResult> {
     await requireTicket(db, boardId, ticketId);
     const row = await db.tasks.findUniqueOrThrow({
          where: { id: ticketId },
          select: {
               ...TICKET_SELECT,
               column: { select: { id: true, title: true } },
               task_comments: { select: { id: true, content: true, created_at: true, source: true, author_email: true, users: { select: { name: true } } }, orderBy: { created_at: 'desc' } },
               task_attachments: { select: { id: true, file_name: true, file_size: true, mime_type: true, created_at: true }, orderBy: { created_at: 'asc' } },
          },
     });
     const { column, task_comments, task_attachments, ...ticket } = row;
     const status = row.status_id && UUID.test(row.status_id)
          ? await db.statuses.findUnique({ where: { id: row.status_id }, select: { id: true, label: true, color: true } })
          : null;
     const body: PublicApiResponse<PublicTicketDetail> = {
          data: {
               ...toTicket(ticket),
               column: column ? { id: column.id, title: column.title ?? '' } : undefined,
               status: status ?? null,
               comments: task_comments.map((c) => ({
                    id: c.id,
                    content: c.content,
                    created_at: c.created_at.toISOString(),
                    source: c.source === 'api' ? 'api' : 'team',
                    author: commentAuthor(c),
               })),
               attachments: task_attachments.map(toAttachment),
          },
     };
     return { body };
}

/**
 * PUT /api/public/tickets/:id: updates title, description, priority, column, status or completion.
 *
 * @param db - Prisma client
 * @param boardId - Token's board
 * @param ticketId - Ticket id
 * @param input - Request body
 * @returns Updated ticket
 */
export async function updateTicket(db: Db, boardId: string, ticketId: string, input: Partial<UpdateTicketInput>): Promise<PublicResult> {
     const before = await requireTicket(db, boardId, ticketId);
     const data: Prisma.tasksUncheckedUpdateInput = {};
     if (input.title !== undefined) {
          if (typeof input.title !== 'string' || !input.title.trim()) throw badRequest('title must be a non-empty string');
          data.title = input.title.trim();
     }
     if (input.description !== undefined) data.description = input.description === null ? null : String(input.description);
     if (input.completed !== undefined) data.completed = input.completed === true;
     if (input.column_id !== undefined) {
          await assertColumn(db, boardId, String(input.column_id));
          data.column_id = String(input.column_id);
          // A column change carries the completed flag, unless the request sets it explicitly
          if (input.completed === undefined && before.column_id) {
               const completed = await completionForMove(db, before, before.column_id, data.column_id);
               if (completed !== undefined) data.completed = completed;
          }
     }
     if (input.status_id !== undefined) {
          if (input.status_id === null) data.status_id = null;
          else {
               await assertStatus(db, boardId, String(input.status_id));
               data.status_id = String(input.status_id);
          }
     }
     if (input.priority !== undefined) {
          if (input.priority === null || input.priority === '') data.priority = null;
          else {
               const id = await resolvePriority(db, String(input.priority));
               if (!id) throw badRequest('Priority not found');
               data.priority = id;
          }
     }
     if (Object.keys(data).length === 0) throw badRequest('No valid fields to update');

     const row = await db.tasks.update({ where: { id: ticketId }, data, select: TICKET_SELECT });

     const changeType = data.column_id !== undefined || data.status_id !== undefined || data.completed !== undefined ? 'status' : data.priority !== undefined ? 'priority' : 'description';
     const details = changeType === 'status' ? 'zmienił(a) status' : changeType === 'priority' ? 'zmienił(a) priorytet' : 'zaktualizował(a) zadanie';
     await notifySlackSafely(db, { boardId, taskId: row.id, taskTitle: row.title ?? '', changeType, changedBy: 'API', details: `${details} (przez API)` });

     // The detail view does not expose the integration keys
     // eslint-disable-next-line @typescript-eslint/no-unused-vars
     const { external_source: _s, external_id: _i, ...ticket } = toTicket(row);
     const body: PublicApiResponse<PublicTicketDetail> = { data: ticket };
     return { body };
}

/**
 * DELETE /api/public/tickets/:id: deletes the ticket with its comments and attachments.
 *
 * @param db - Prisma client
 * @param storage - File storage (attachment files are removed too)
 * @param boardId - Token's board
 * @param ticketId - Ticket id
 * @returns Confirmation
 */
export async function deleteTicket(db: Db, storage: FileStorage, boardId: string, ticketId: string): Promise<PublicResult> {
     await requireTicket(db, boardId, ticketId);
     const files = await db.task_attachments.findMany({ where: { task_id: ticketId }, select: { file_path: true } });
     await db.tasks.delete({ where: { id: ticketId } });
     await storage.remove('attachments', files.map((f) => f.file_path)).catch(() => undefined);
     return { body: { success: true, message: 'Ticket deleted' } };
}

/**
 * GET /api/public/tickets/:id/comments: top-level comments, newest first.
 *
 * @param db - Prisma client
 * @param boardId - Token's board
 * @param ticketId - Ticket id
 * @returns Comments
 */
export async function listComments(db: Db, boardId: string, ticketId: string): Promise<PublicResult> {
     await requireTicket(db, boardId, ticketId);
     const rows = await db.task_comments.findMany({
          where: { task_id: ticketId, parent_id: null },
          select: { id: true, content: true, created_at: true, source: true, author_email: true, users: { select: { name: true } } },
          orderBy: { created_at: 'desc' },
     });
     const body: PublicApiResponse<PublicComment[]> = {
          data: rows.map((c) => ({ id: c.id, content: c.content, created_at: c.created_at.toISOString(), author: commentAuthor(c) })),
     };
     return { body };
}

/**
 * POST /api/public/tickets/:id/comments: adds a comment as an outside author.
 *
 * @param db - Prisma client
 * @param boardId - Token's board
 * @param ticketId - Ticket id
 * @param input - Request body (content, author_email)
 * @returns 201 with the comment
 */
export async function addComment(db: Db, boardId: string, ticketId: string, input: Partial<CreateCommentInput>): Promise<PublicResult> {
     const content = typeof input.content === 'string' ? input.content.trim() : '';
     const authorEmail = typeof input.author_email === 'string' ? input.author_email.trim() : '';
     if (!content) throw badRequest('content is required and must be non-empty string');
     if (!authorEmail) throw badRequest('author_email is required for API comments');
     const ticket = await requireTicket(db, boardId, ticketId);

     const comment = await db.task_comments.create({
          data: { task_id: ticketId, content, user_id: null, source: 'api', author_email: authorEmail },
          select: { id: true, content: true, created_at: true },
     });
     await notifySlackSafely(db, { boardId, taskId: ticketId, taskTitle: ticket.title, changeType: 'comment', changedBy: authorEmail, details: content });
     const body: PublicApiResponse<PublicComment> = { data: { id: comment.id, content: comment.content, created_at: comment.created_at.toISOString(), author: { name: authorEmail } } };
     return { status: 201, body };
}

/**
 * GET /api/public/tickets/:id/attachments: attachments, newest first.
 *
 * @param db - Prisma client
 * @param boardId - Token's board
 * @param ticketId - Ticket id
 * @returns Attachments
 */
export async function listAttachments(db: Db, boardId: string, ticketId: string): Promise<PublicResult> {
     await requireTicket(db, boardId, ticketId);
     const rows = await db.task_attachments.findMany({
          where: { task_id: ticketId },
          select: { id: true, file_name: true, file_size: true, mime_type: true, created_at: true },
          orderBy: { created_at: 'desc' },
     });
     return { body: { data: rows.map(toAttachment) } satisfies PublicApiResponse<PublicAttachment[]> };
}

/**
 * POST /api/public/tickets/:id/attachments: stores a file sent as multipart field "file".
 *
 * @param db - Prisma client
 * @param storage - File storage
 * @param boardId - Token's board
 * @param ticketId - Ticket id
 * @param file - Uploaded file
 * @returns 201 with the attachment
 */
export async function addAttachment(db: Db, storage: FileStorage, boardId: string, ticketId: string, file: File | null): Promise<PublicResult> {
     if (!file) throw badRequest('No file provided. Use "file" field.');
     if (file.size > MAX_TICKET_FILE_BYTES) throw badRequest(`File too large. Maximum size is ${MAX_TICKET_FILE_BYTES / 1024 / 1024}MB.`);
     await requireTicket(db, boardId, ticketId);

     const ext = path.extname(file.name).toLowerCase();
     const filePath = `task-attachments/${ticketId}/${Date.now()}-${randomUUID()}${/^\.[a-z0-9]{1,8}$/.test(ext) ? ext : ''}`;
     await storage.write('attachments', filePath, Buffer.from(await file.arrayBuffer()));
     try {
          const row = await db.task_attachments.create({
               data: { task_id: ticketId, file_name: file.name, file_path: filePath, file_size: file.size, mime_type: file.type || 'application/octet-stream', uploaded_by: null },
               select: { id: true, file_name: true, file_size: true, mime_type: true, created_at: true },
          });
          return { status: 201, body: { data: toAttachment(row) } satisfies PublicApiResponse<PublicAttachment> };
     } catch (err) {
          await storage.remove('attachments', [filePath]);
          throw err instanceof RpcError ? err : new Error('Failed to save attachment', { cause: err });
     }
}
