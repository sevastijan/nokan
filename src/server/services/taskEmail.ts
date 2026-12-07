/**
 * Task e-mail notifications: resolves the recipient, honours their
 * preferences, never mails the actor themselves, then sends via Resend.
 *
 * @module server/services/taskEmail
 */

import type { Db } from '@/server/db/client';
import type { EmailNotificationType } from '@/app/types/emailTypes';
import { sendEmailNotification } from '@/app/lib/email/emailService';
import { loadTaskKey } from './taskLinks';

/** What to send and to whom. */
export interface TaskEmailRequest {
     type: EmailNotificationType;
     taskId: string;
     taskTitle: string;
     boardId: string;
     boardName?: string;
     recipientId: string;
     metadata?: Record<string, string | undefined>;
}

/** Outcome of a send attempt. */
export type TaskEmailResult =
     | { status: 'sent' }
     | { status: 'skipped'; reason: 'User has disabled this notification type' | 'Cannot send notification to yourself' }
     | { status: 'recipient_not_found' }
     | { status: 'failed'; error: string };

/** Notification type to its preference column. */
const PREFERENCE_KEY: Record<EmailNotificationType, string> = {
     task_assigned: 'email_task_assigned',
     task_unassigned: 'email_task_unassigned',
     status_changed: 'email_status_changed',
     priority_changed: 'email_priority_changed',
     new_comment: 'email_new_comment',
     due_date_changed: 'email_due_date_changed',
     collaborator_added: 'email_collaborator_added',
     collaborator_removed: 'email_collaborator_removed',
     mention: 'email_mention',
     new_submission: 'email_new_submission',
};

/** Transport, injectable for tests. */
export type EmailSender = typeof sendEmailNotification;

/**
 * Sends one task notification e-mail.
 *
 * @param db - Prisma client.
 * @param req - Notification.
 * @param actorEmail - E-mail of the user who caused it (never notified).
 * @param send - Transport; defaults to Resend.
 * @returns What happened.
 */
export async function sendTaskEmail(db: Db, req: TaskEmailRequest, actorEmail: string, send: EmailSender = sendEmailNotification): Promise<TaskEmailResult> {
     const recipient = await db.users.findUnique({ where: { id: req.recipientId }, select: { email: true } });
     if (!recipient) return { status: 'recipient_not_found' };

     const prefs = (await db.notification_preferences.findUnique({ where: { user_id: req.recipientId } })) as Record<string, unknown> | null;
     if (prefs && prefs[PREFERENCE_KEY[req.type]] === false) return { status: 'skipped', reason: 'User has disabled this notification type' };
     if (recipient.email === actorEmail) return { status: 'skipped', reason: 'Cannot send notification to yourself' };

     const taskKey = await loadTaskKey(db, req.taskId).catch(() => null);
     const result = await send({ ...req, taskKey, recipientEmail: recipient.email, metadata: req.metadata as Record<string, string> | undefined });
     return result.success ? { status: 'sent' } : { status: 'failed', error: result.error || 'Failed to send email' };
}

/**
 * Fire-and-forget variant: never throws.
 *
 * @param db - Prisma client.
 * @param req - Notification.
 * @param actorEmail - E-mail of the actor.
 */
export async function sendTaskEmailSafely(db: Db, req: TaskEmailRequest, actorEmail: string): Promise<void> {
     try {
          const r = await sendTaskEmail(db, req, actorEmail);
          if (r.status === 'failed') console.error('[email] send failed', { taskId: req.taskId, error: r.error });
     } catch (err) {
          console.error('[email] send failed', { taskId: req.taskId, err });
     }
}
