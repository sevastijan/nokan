/* eslint-disable @typescript-eslint/no-explicit-any -- row mappers take Prisma rows with varying includes */
/**
 * Task collaborators, task history (snapshots), in-app notifications and
 * notification preferences.
 *
 * @module server/rpc/procedures/taskExtras
 */

import type { Comment, TaskSnapshot, User } from '@/app/types/globalTypes';
import type { NotificationPreferences, NotificationPreferencesInput } from '@/app/types/emailTypes';
import { procedure } from '../procedure';
import { USER_CARD, collaboratorsOf } from '../mappers';
import { badRequest, forbidden, notFound } from '../errors';
import { serialize, dateOnly } from '@/server/db/serialize';
import { assertSelf, assertTaskAccess, assertBoardAccess, assertRecipientOnBoard } from '@/server/auth/access';
import { isManager } from '@/server/auth/current-user';
import { pickSnapshotFields, SNAPSHOTABLE_FIELDS } from '@/app/lib/taskSnapshots';
import { recordTaskSnapshot } from '@/server/services/taskSnapshots';
import { sendPushSafely } from '@/server/services/push';
import { resolveTaskPath } from '@/server/services/taskLinks';
import { changedReferences, referencesOffBoard } from '@/server/tasks/references';

/** In-app notification row as the UI sees it. */
export interface NotificationDto {
     id: string;
     user_id: string;
     type: string;
     task_id?: string | null;
     board_id?: string | null;
     message: string | null;
     read: boolean | null;
     created_at: string | null;
}

/** Preference flags a user may change. */
const PREFERENCE_FIELDS = [
     'email_task_assigned',
     'email_task_unassigned',
     'email_status_changed',
     'email_priority_changed',
     'email_new_comment',
     'email_due_date_changed',
     'email_collaborator_added',
     'email_collaborator_removed',
     'email_mention',
     'email_new_submission',
     'push_enabled',
     'push_chat_enabled',
] as const;

const SNAPSHOT_DATE_FIELDS = new Set(['start_date', 'end_date', 'due_date']);

/**
 * Keeps only known preference flags.
 *
 * @param input - Flags from the client.
 * @returns Flags safe to write.
 */
function pickPreferences(input: NotificationPreferencesInput): Partial<Record<(typeof PREFERENCE_FIELDS)[number], boolean>> {
     const out: Partial<Record<(typeof PREFERENCE_FIELDS)[number], boolean>> = {};
     for (const key of PREFERENCE_FIELDS) if (typeof input[key] === 'boolean') out[key] = input[key];
     return out;
}

export const collaboratorProcedures = {
     getTaskCollaborators: procedure<string, User[]>(async ({ db, user }, taskId) => {
          await assertTaskAccess(db, user, taskId);
          const rows = await db.task_collaborators.findMany({ where: { task_id: taskId }, select: { users: { select: USER_CARD } } });
          return collaboratorsOf(rows);
     }),

     /** Adds a collaborator; adding an existing one is a no-op. */
     addTaskCollaborator: procedure<{ taskId: string; userId: string }, { taskId: string; userId: string }>(async ({ db, user }, { taskId, userId }) => {
          await assertTaskAccess(db, user, taskId);
          await db.task_collaborators.createMany({ data: [{ task_id: taskId, user_id: userId }], skipDuplicates: true });
          return { taskId, userId };
     }),

     removeTaskCollaborator: procedure<{ taskId: string; userId: string }, { taskId: string; userId: string }>(async ({ db, user }, { taskId, userId }) => {
          await assertTaskAccess(db, user, taskId);
          await db.task_collaborators.deleteMany({ where: { task_id: taskId, user_id: userId } });
          return { taskId, userId };
     }),

     /** Replaces the collaborator set with the given ids. */
     updateTaskCollaborators: procedure<{ taskId: string; collaboratorIds: string[]; boardId?: string }, { taskId: string; collaboratorIds: string[]; boardId?: string }>(
          async ({ db, user }, args) => {
               await assertTaskAccess(db, user, args.taskId);
               await db.$transaction([
                    db.task_collaborators.deleteMany({ where: { task_id: args.taskId, user_id: { notIn: args.collaboratorIds } } }),
                    db.task_collaborators.createMany({ data: args.collaboratorIds.map((id) => ({ task_id: args.taskId, user_id: id })), skipDuplicates: true }),
               ]);
               return args;
          },
     ),
};

export const taskSnapshotProcedures = {
     /** Task history, newest version first, with the author. */
     getTaskSnapshots: procedure<string, TaskSnapshot[]>(async ({ db, user }, taskId) => {
          await assertTaskAccess(db, user, taskId);
          const rows = await db.task_snapshots.findMany({ where: { task_id: taskId }, orderBy: { version: 'desc' }, include: { users: { select: USER_CARD } } });
          return rows.map((r) => ({
               id: r.id,
               task_id: r.task_id,
               version: r.version,
               changed_by: r.changed_by,
               changed_by_user: r.users ? { ...r.users, name: r.users.name ?? '' } : null,
               snapshot: r.snapshot as Record<string, unknown>,
               changed_fields: r.changed_fields,
               created_at: r.created_at.toISOString(),
          }));
     }),

     /** Restores the fields stored in a snapshot and records the pre-restore state as a new version. */
     restoreTaskSnapshot: procedure<{ taskId: string; snapshotId: string; userId?: string }, { success: boolean }>(async ({ db, user }, { taskId, snapshotId }) => {
          await assertTaskAccess(db, user, taskId);
          const snap = await db.task_snapshots.findFirst({ where: { id: snapshotId, task_id: taskId }, select: { snapshot: true } });
          if (!snap) throw notFound('Snapshot not found');
          const current = await db.tasks.findUnique({ where: { id: taskId } });
          if (!current) throw notFound('Task not found');

          const stored = snap.snapshot as Record<string, unknown>;
          const data: Record<string, unknown> = {};
          for (const field of SNAPSHOTABLE_FIELDS) {
               if (!(field in stored)) continue;
               data[field] = SNAPSHOT_DATE_FIELDS.has(field) ? dateOnly(stored[field] as string | null) : stored[field];
          }
          // A snapshot may point at a column, status or parent the task's board no longer has: those stay as they are
          for (const key of await referencesOffBoard(db, current.board_id, changedReferences(data, current))) delete data[key];
          await db.tasks.update({ where: { id: taskId }, data });
          await recordTaskSnapshot(db, { taskId, changedBy: user.id, snapshot: pickSnapshotFields(serialize('tasks', current)), changedFields: ['restored'] });
          return { success: true };
     }),
};

export const notificationProcedures = {
     /** Creates a notification for a user (usually someone else) and pushes it to their devices. */
     addNotification: procedure<{ user_id: string; type: string; task_id?: string; board_id?: string; message: string }, NotificationDto>(async ({ db, user }, payload) => {
          // A notification is always about a task or a board, comes from somebody who can
          // open it and goes to somebody who can open it too
          let boardId: string;
          if (payload.task_id) {
               boardId = await assertTaskAccess(db, user, payload.task_id);
               if (payload.board_id && payload.board_id !== boardId) throw badRequest('Task is on another board');
          } else if (payload.board_id) {
               boardId = payload.board_id;
               await assertBoardAccess(db, user, boardId);
          } else {
               throw badRequest('task_id or board_id is required');
          }
          await assertRecipientOnBoard(db, payload.user_id, boardId);
          const row = await db.notifications.create({
               data: { user_id: payload.user_id, type: payload.type, task_id: payload.task_id ?? null, board_id: payload.board_id ?? null, message: payload.message, read: false },
          });
          const url = payload.board_id && payload.task_id ? await resolveTaskPath(db, payload.board_id, payload.task_id) : '/dashboard';
          void sendPushSafely(db, {
               userId: payload.user_id,
               title: 'Nowe powiadomienie',
               body: payload.message.length > 100 ? payload.message.slice(0, 100) + '...' : payload.message,
               url,
               tag: `notification-${row.id}`,
               type: 'notification',
          });
          return serialize<NotificationDto>('notifications', row);
     }),

     getNotifications: procedure<string, NotificationDto[]>(async ({ db, user }, userId) => {
          assertSelf(user, userId);
          const rows = await db.notifications.findMany({ where: { user_id: userId }, orderBy: { created_at: 'desc' } });
          return serialize<NotificationDto[]>('notifications', rows);
     }),

     deleteNotification: procedure<{ id: string }, { id: string; user_id?: string }>(async ({ db, user }, { id }) => {
          await db.notifications.deleteMany({ where: { id, user_id: user.id } });
          return { id, user_id: user.id };
     }),

     markNotificationRead: procedure<{ id: string }, { id: string; user_id?: string }>(async ({ db, user }, { id }) => {
          await db.notifications.updateMany({ where: { id, user_id: user.id }, data: { read: true } });
          return { id, user_id: user.id };
     }),
};

/**
 * Preferences row in the UI shape (timestamps as ISO, flags defaulting to true).
 *
 * @param row - notification_preferences row.
 * @returns Preferences.
 */
function toPreferences(row: Record<string, unknown>): NotificationPreferences {
     const s = serialize<Record<string, any>>('notification_preferences', row);
     const flags = Object.fromEntries(PREFERENCE_FIELDS.map((k) => [k, s[k] ?? true]));
     return { id: s.id, user_id: s.user_id, ...flags, created_at: s.created_at, updated_at: s.updated_at } as NotificationPreferences;
}

export const preferenceProcedures = {
     /** The user's preferences; a row with defaults is created on first read. */
     getNotificationPreferences: procedure<string, NotificationPreferences>(async ({ db, user }, userId) => {
          assertSelf(user, userId);
          const row = await db.notification_preferences.upsert({ where: { user_id: userId }, create: { user_id: userId }, update: {} });
          return toPreferences(row);
     }),

     updateNotificationPreferences: procedure<{ userId: string; preferences: NotificationPreferencesInput }, NotificationPreferences>(async ({ db, user }, { userId, preferences }) => {
          assertSelf(user, userId);
          const flags = pickPreferences(preferences);
          const row = await db.notification_preferences.upsert({
               where: { user_id: userId },
               create: { user_id: userId, ...flags },
               update: { ...flags, updated_at: new Date() },
          });
          return toPreferences(row);
     }),
};


export const commentProcedures = {
     /** Comments of a task, oldest first, with author (API comments show the sender's e-mail). */
     getTaskComments: procedure<string, Comment[]>(async ({ db, user }, taskId) => {
          await assertTaskAccess(db, user, taskId);
          const rows = await db.task_comments.findMany({ where: { task_id: taskId }, orderBy: { created_at: 'asc' }, include: { users: { select: { id: true, name: true, email: true, image: true } } } });
          return rows.map(({ users, ...c }) => {
               const author =
                    c.source === 'api'
                         ? { id: 'api', name: c.author_email || 'API', email: c.author_email || null, image: null }
                         : users
                           ? { ...users, name: users.name ?? '' }
                           : null;
               return { ...serialize<Comment>('task_comments', c), author } as Comment;
          });
     }),

     addTaskComment: procedure<{ taskId: string; content: string; parentId?: string | null }, { id: string }>(async ({ db, user }, { taskId, content, parentId }) => {
          await assertTaskAccess(db, user, taskId);
          if (!content?.trim()) throw badRequest('Empty comment');
          if (parentId) {
               const parent = await db.task_comments.findUnique({ where: { id: parentId }, select: { task_id: true } });
               if (parent?.task_id !== taskId) throw badRequest('Parent comment is on another task');
          }
          const row = await db.task_comments.create({ data: { task_id: taskId, user_id: user.id, content: content.trim(), parent_id: parentId || null }, select: { id: true } });
          return row;
     }),

     /** Deletes a comment: its author or a manager. */
     deleteTaskComment: procedure<{ commentId: string }, null>(async ({ db, user }, { commentId }) => {
          const c = await db.task_comments.findUnique({ where: { id: commentId }, select: { task_id: true, user_id: true } });
          if (!c) throw notFound('Comment not found');
          await assertTaskAccess(db, user, c.task_id);
          if (c.user_id !== user.id && !isManager(user)) throw forbidden('Only the author can delete a comment');
          await db.task_comments.delete({ where: { id: commentId } });
          return null;
     }),
};
