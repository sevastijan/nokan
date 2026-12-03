/* eslint-disable @typescript-eslint/no-explicit-any -- row mappers take Prisma rows with varying includes */
/**
 * Client submissions: a client's request becomes a task on the board plus a
 * submission record; managers are notified in-app and by e-mail.
 *
 * @module server/rpc/procedures/submissions
 */

import type { ClientSubmission } from '@/app/types/globalTypes';
import type { Db } from '@/server/db/client';
import type { CurrentUser } from '@/server/auth/current-user';
import { isManager } from '@/server/auth/current-user';
import { procedure } from '../procedure';
import { badRequest, forbidden, notFound } from '../errors';
import { serialize } from '@/server/db/serialize';
import { assertBoardAccess } from '@/server/auth/access';
import { sendTaskEmailSafely } from '@/server/services/taskEmail';

const UNKNOWN_BOARD = 'Nieznany board';

/**
 * Submission in the UI shape, built from its task (falls back to the submission's own fields).
 *
 * @param sub - Submission row.
 * @param task - Linked task row, if any.
 * @param boardTitle - Board title.
 * @param client - Submitting client, for the list view.
 * @returns ClientSubmission.
 */
function toSubmission(
     sub: { id: string; title: string; description: string; priority: string; client_id: string; board_id: string; column_id: string; task_id: string | null; created_at: Date | null; updated_at: Date | null },
     task: { id: string; title: string | null; description: string | null; column_id: string; board_id: string; priority: string | null; user_id: string | null; sort_order: number; completed: boolean; created_at: Date; updated_at: Date } | null,
     boardTitle: string,
     client?: { name: string | null; email: string } | null,
): ClientSubmission {
     const t = task ? serialize<Record<string, any>>('tasks', task) : null;
     const s = serialize<Record<string, any>>('submissions', sub);
     return {
          id: t?.id || sub.task_id || '',
          title: t?.title ?? sub.title,
          description: t?.description ?? sub.description ?? '',
          column_id: t?.column_id ?? sub.column_id,
          board_id: t?.board_id ?? sub.board_id,
          board_title: boardTitle,
          priority: t?.priority ?? sub.priority,
          user_id: t ? t.user_id : sub.client_id,
          order: t?.sort_order ?? 0,
          sort_order: t?.sort_order ?? 0,
          completed: t?.completed ?? false,
          created_at: t?.created_at || s.created_at,
          updated_at: t?.updated_at || s.updated_at,
          submission_id: sub.id,
          task_id: t?.id ?? sub.task_id ?? undefined,
          ...(client !== undefined ? { client_name: client?.name || '', client_email: client?.email || '' } : {}),
          status: null,
     } as ClientSubmission;
}

/**
 * Loads a submission the caller may change: its client or a manager.
 *
 * @param db - Prisma client.
 * @param user - Caller.
 * @param submissionId - Submission.
 * @returns The submission row.
 */
async function loadEditable(db: Db, user: CurrentUser, submissionId: string) {
     const sub = await db.submissions.findUnique({ where: { id: submissionId } });
     if (!sub) throw notFound('Submission not found');
     if (sub.client_id !== user.id && !isManager(user)) throw forbidden();
     return sub;
}

export const submissionProcedures = {
     createSubmission: procedure<{ title: string; description: string; priority: string; client_id: string; board_id: string }, ClientSubmission>(async ({ db, user }, input) => {
          if (input.client_id !== user.id) throw forbidden('Cannot submit on behalf of somebody else');
          await assertBoardAccess(db, user, input.board_id);
          const column = await db.columns.findFirst({ where: { board_id: input.board_id }, orderBy: { order: 'asc' }, select: { id: true } });
          if (!column) throw badRequest('No columns found on this board');
          const status = await db.statuses.findFirst({ where: { board_id: input.board_id }, orderBy: { order_index: 'asc' }, select: { id: true } });

          const { task, submission } = await db.$transaction(async (tx) => {
               const task = await tx.tasks.create({
                    data: { title: input.title, description: input.description, priority: input.priority, board_id: input.board_id, column_id: column.id, user_id: input.client_id, completed: false, sort_order: 0, status_id: status?.id ?? null },
               });
               const submission = await tx.submissions.create({
                    data: { title: input.title, description: input.description, priority: input.priority, client_id: input.client_id, board_id: input.board_id, column_id: column.id, task_id: task.id, status: 'pending' },
               });
               return { task, submission };
          });

          const board = await db.boards.findUnique({ where: { id: input.board_id }, select: { title: true } });
          const boardTitle = board?.title ?? UNKNOWN_BOARD;
          await notifyManagers(db, user, { taskId: task.id, boardId: input.board_id, boardTitle, title: input.title, description: input.description });
          return toSubmission(submission, task, boardTitle);
     }),

     /** All submissions for managers; a client sees only their own. Newest first. */
     getAllSubmissions: procedure<void, ClientSubmission[]>(async ({ db, user }) => {
          const rows = await db.submissions.findMany({
               where: isManager(user) ? {} : { client_id: user.id },
               orderBy: { created_at: 'desc' },
               include: { tasks: true, users: { select: { name: true, email: true } }, boards: { select: { title: true } } },
          });
          return rows.map((r) => toSubmission(r, r.tasks, r.boards?.title ?? UNKNOWN_BOARD, r.users));
     }),

     updateSubmission: procedure<{ submissionId: string; taskId: string; data: { title?: string; description?: string; priority?: string } }, ClientSubmission>(async ({ db, user }, { submissionId, data }) => {
          const sub = await loadEditable(db, user, submissionId);
          const fields: { title?: string; description?: string; priority?: string } = {};
          for (const k of ['title', 'description', 'priority'] as const) if (data[k] !== undefined) fields[k] = data[k];
          const [updated, task] = await db.$transaction(async (tx) => {
               const updated = await tx.submissions.update({ where: { id: sub.id }, data: fields });
               const task = sub.task_id ? await tx.tasks.update({ where: { id: sub.task_id }, data: fields }) : null;
               return [updated, task] as const;
          });
          const board = await db.boards.findUnique({ where: { id: updated.board_id }, select: { title: true } });
          return toSubmission(updated, task, board?.title ?? UNKNOWN_BOARD);
     }),

     /** Deletes the submission and its task. */
     deleteSubmission: procedure<{ submissionId: string; taskId: string }, null>(async ({ db, user }, { submissionId }) => {
          const sub = await loadEditable(db, user, submissionId);
          await db.$transaction([db.submissions.delete({ where: { id: sub.id } }), ...(sub.task_id ? [db.tasks.deleteMany({ where: { id: sub.task_id } })] : [])]);
          return null;
     }),
};

/**
 * Notifies every OWNER and PROJECT_MANAGER (except the submitter) in-app and by e-mail.
 * Best-effort: failures are logged.
 *
 * @param db - Prisma client.
 * @param submitter - Client who submitted.
 * @param info - Task, board and text of the submission.
 */
async function notifyManagers(db: Db, submitter: CurrentUser, info: { taskId: string; boardId: string; boardTitle: string; title: string; description: string }): Promise<void> {
     try {
          const managers = await db.users.findMany({ where: { role: { in: ['OWNER', 'PROJECT_MANAGER'] }, NOT: { id: submitter.id } }, select: { id: true } });
          if (managers.length === 0) return;
          const clientName = submitter.name || 'Klient';
          const message = `Nowe zgłoszenie od ${clientName}: ${info.title}`;
          await db.notifications.createMany({
               data: managers.map((m) => ({ user_id: m.id, type: 'new_submission', task_id: info.taskId, board_id: info.boardId, message, read: false })),
          });
          for (const m of managers) {
               void sendTaskEmailSafely(
                    db,
                    {
                         type: 'new_submission',
                         taskId: info.taskId,
                         taskTitle: info.title,
                         boardId: info.boardId,
                         boardName: info.boardTitle,
                         recipientId: m.id,
                         metadata: { clientName, submissionDescription: info.description.substring(0, 100) },
                    },
                    submitter.email,
               );
          }
     } catch (err) {
          console.error('[createSubmission] notification error (non-blocking):', err);
     }
}
