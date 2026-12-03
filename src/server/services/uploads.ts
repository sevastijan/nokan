/**
 * Upload, download and deletion of files, with the access rules of each kind:
 * task attachments and images need access to the task's board, chat files
 * need channel membership, board avatars need board access, user avatars
 * belong to their user.
 *
 * @module server/services/uploads
 */

import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { Db } from '@/server/db/client';
import type { CurrentUser } from '@/server/auth/current-user';
import { assertBoardAccess, assertTaskAccess } from '@/server/auth/access';
import { assertMember } from '@/server/rpc/procedures/chat';
import { badRequest, forbidden, notFound } from '@/server/rpc/errors';
import { recordTaskSnapshot } from '@/server/services/taskSnapshots';
import { notifySlackSafely } from '@/app/lib/slack/sendSlackNotification';
import { publicFileUrl, type FileStorage } from '@/server/storage/storage';

/** Size limits in bytes. */
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

/** Dependencies of the upload services. */
export interface UploadDeps {
     db: Db;
     storage: FileStorage;
     user: CurrentUser;
}

/**
 * @param file - Uploaded file
 * @param max - Size limit in bytes
 * @param message - Error message for an oversized file
 * @throws RpcError 400 when missing, empty or too large
 */
function assertFile(file: File | null, max: number, message: string): asserts file is File {
     if (!file || file.size === 0) throw badRequest('No file provided');
     if (file.size > max) throw badRequest(message);
}

/**
 * @param file - Uploaded file
 * @returns Lower-case extension with a dot (only letters and digits), or ''
 */
function extensionOf(file: File): string {
     const ext = path.extname(file.name).toLowerCase();
     return /^\.[a-z0-9]{1,8}$/.test(ext) ? ext : '';
}

/**
 * @param file - Uploaded file
 * @returns File contents
 */
async function bytes(file: File): Promise<Buffer> {
     return Buffer.from(await file.arrayBuffer());
}

/**
 * Stores a task attachment, records it in the task history and notifies Slack.
 *
 * @param deps - Database, storage and caller
 * @param input - Task and file
 * @returns The task_attachments row
 */
export async function uploadTaskAttachment({ db, storage, user }: UploadDeps, input: { taskId: string; file: File | null }) {
     if (!input.taskId) throw badRequest('Task ID is required');
     assertFile(input.file, MAX_ATTACHMENT_BYTES, 'File too large. Maximum size is 10MB.');
     const file = input.file;
     const boardId = await assertTaskAccess(db, user, input.taskId);

     const filePath = `task-attachments/${input.taskId}/${Date.now()}-${randomUUID()}${extensionOf(file)}`;
     await storage.write('attachments', filePath, await bytes(file));
     let attachment;
     try {
          attachment = await db.task_attachments.create({
               data: { task_id: input.taskId, file_name: file.name, file_path: filePath, file_size: file.size, mime_type: file.type || null, uploaded_by: user.id },
          });
     } catch (err) {
          await storage.remove('attachments', [filePath]);
          throw err;
     }

     await recordTaskSnapshot(db, { taskId: input.taskId, changedBy: user.id, snapshot: { attachment_added: file.name }, changedFields: ['attachment_added'] });
     const task = await db.tasks.findUnique({ where: { id: input.taskId }, select: { title: true } });
     await notifySlackSafely(db, {
          boardId,
          taskId: input.taskId,
          taskTitle: task?.title ?? '',
          changeType: 'attachment',
          changedBy: user.id,
          details: `dodał(a) załącznik: ${file.name}`,
     });
     return attachment;
}

/**
 * Deletes a task attachment and its file.
 *
 * @param deps - Database, storage and caller
 * @param attachmentId - Attachment id
 */
export async function deleteTaskAttachment({ db, storage, user }: UploadDeps, attachmentId: string): Promise<void> {
     if (!attachmentId) throw badRequest('Attachment ID is required');
     const attachment = await db.task_attachments.findUnique({ where: { id: attachmentId } });
     if (!attachment) throw notFound('Attachment not found');
     await assertTaskAccess(db, user, attachment.task_id);
     await db.task_attachments.delete({ where: { id: attachmentId } });
     await storage.remove('attachments', [attachment.file_path]);
}

/**
 * Reads a task attachment the caller may see.
 *
 * @param deps - Database, storage and caller
 * @param filePath - Stored path
 * @returns Contents, original name and type
 */
export async function readTaskAttachment({ db, storage, user }: UploadDeps, filePath: string) {
     if (!filePath) throw badRequest('File path is required');
     const attachment = await db.task_attachments.findFirst({ where: { file_path: filePath } });
     if (!attachment) throw notFound('File not found');
     await assertTaskAccess(db, user, attachment.task_id);
     const file = await storage.read('attachments', filePath);
     if (!file) throw notFound('File not found');
     return { data: file.data, fileName: attachment.file_name, contentType: attachment.mime_type || file.contentType };
}

/**
 * Stores a chat attachment of a message the caller can see.
 *
 * @param deps - Database, storage and caller
 * @param input - Channel, message and file
 * @returns The chat_attachments row
 */
export async function uploadChatAttachment({ db, storage, user }: UploadDeps, input: { channelId: string; messageId: string; file: File | null }) {
     if (!input.channelId || !input.messageId) throw badRequest('channelId and messageId are required');
     assertFile(input.file, MAX_ATTACHMENT_BYTES, 'File too large. Maximum size is 10MB.');
     const file = input.file;
     await assertMember(db, user, input.channelId);
     const message = await db.chat_messages.findUnique({ where: { id: input.messageId }, select: { channel_id: true, user_id: true } });
     if (!message || message.channel_id !== input.channelId) throw notFound('Message not found');
     if (message.user_id !== user.id) throw forbidden('Only the author can attach files to a message');

     const filePath = `${input.channelId}/${Date.now()}-${randomUUID()}${extensionOf(file)}`;
     await storage.write('chat-attachments', filePath, await bytes(file));
     try {
          return await db.chat_attachments.create({
               data: { message_id: input.messageId, file_name: file.name, file_path: filePath, file_size: file.size, mime_type: file.type || 'application/octet-stream', uploaded_by: user.id },
          });
     } catch (err) {
          await storage.remove('chat-attachments', [filePath]);
          throw err;
     }
}

/**
 * Reads a chat attachment of a channel the caller belongs to.
 *
 * @param deps - Database, storage and caller
 * @param filePath - Stored path
 * @returns Contents, original name and type
 */
export async function readChatAttachment({ db, storage, user }: UploadDeps, filePath: string) {
     if (!filePath) throw badRequest('filePath is required');
     const attachment = await db.chat_attachments.findFirst({ where: { file_path: filePath }, include: { chat_messages: { select: { channel_id: true } } } });
     if (!attachment) throw notFound('File not found');
     await assertMember(db, user, attachment.chat_messages.channel_id);
     const file = await storage.read('chat-attachments', filePath);
     if (!file) throw notFound('File not found');
     return { data: file.data, fileName: attachment.file_name, contentType: attachment.mime_type || file.contentType };
}

/**
 * Stores an image for a task description. Without a task (a draft of a new
 * task) the image is stored under the user's draft folder and not recorded.
 *
 * @param deps - Database, storage and caller
 * @param input - Optional task and the image
 * @returns The task_images row (if any) with its public URL as signed_url
 */
export async function uploadTaskImage({ db, storage, user }: UploadDeps, input: { taskId: string; file: File | null }) {
     assertFile(input.file, MAX_ATTACHMENT_BYTES, 'Plik za duży (max 10MB)');
     const file = input.file;
     if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') throw badRequest('Plik musi być obrazem');
     const name = `${Date.now()}-${randomUUID()}${extensionOf(file) || '.jpg'}`;

     if (!input.taskId) {
          const filePath = `draft-images/${user.id}/${name}`;
          await storage.write('task-images', filePath, await bytes(file));
          return { signed_url: publicFileUrl('task-images', filePath) };
     }

     await assertTaskAccess(db, user, input.taskId);
     const filePath = `${input.taskId}/${name}`;
     await storage.write('task-images', filePath, await bytes(file));
     try {
          const image = await db.task_images.create({
               data: { task_id: input.taskId, file_name: file.name, file_path: filePath, file_size: file.size, mime_type: file.type, uploaded_by: user.id },
          });
          return { ...image, signed_url: publicFileUrl('task-images', filePath) };
     } catch (err) {
          await storage.remove('task-images', [filePath]);
          throw err;
     }
}

/**
 * Stores an image pasted into a wiki page.
 *
 * @param deps - Storage (and caller, for the signed-in check done by the route)
 * @param file - The image
 * @returns Public URL
 */
export async function uploadWikiImage({ storage }: UploadDeps, file: File | null): Promise<string> {
     assertFile(file, MAX_ATTACHMENT_BYTES, 'File too large (max 10MB)');
     if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') throw badRequest('Only images can be uploaded');
     const filePath = `wiki/${Date.now()}-${randomUUID()}${extensionOf(file) || '.png'}`;
     await storage.write('wiki-images', filePath, await bytes(file));
     return publicFileUrl('wiki-images', filePath);
}

/**
 * Replaces the caller's avatar.
 *
 * @param deps - Storage and caller
 * @param file - The image
 * @returns Public URL (with a cache-busting version)
 */
export async function uploadUserAvatar({ storage, user }: UploadDeps, file: File | null): Promise<string> {
     assertFile(file, MAX_AVATAR_BYTES, 'File too large (max 5MB)');
     if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') throw badRequest('Only images can be uploaded');
     const folder = `${user.id}`;
     const filePath = `${folder}/avatar${extensionOf(file) || '.jpg'}`;
     const old = (await storage.list('avatars', folder)).filter((n) => n.startsWith('avatar'));
     await storage.remove('avatars', old.map((n) => `${folder}/${n}`));
     await storage.write('avatars', filePath, await bytes(file), { upsert: true });
     return `${publicFileUrl('avatars', filePath)}?t=${Date.now()}`;
}

/**
 * Replaces a board's avatar.
 *
 * @param deps - Database, storage and caller
 * @param input - Board and image
 * @returns Public URL (with a cache-busting version)
 */
export async function uploadBoardAvatar({ db, storage, user }: UploadDeps, input: { boardId: string; file: File | null }): Promise<string> {
     if (!input.boardId) throw badRequest('File and boardId required');
     assertFile(input.file, MAX_AVATAR_BYTES, 'File too large (max 5MB)');
     if (!input.file.type.startsWith('image/') || input.file.type === 'image/svg+xml') throw badRequest('Only images can be uploaded');
     await assertBoardAccess(db, user, input.boardId);
     const filePath = `board-${input.boardId}/avatar.png`;
     await storage.write('avatars', filePath, await bytes(input.file), { upsert: true });
     return `${publicFileUrl('avatars', filePath)}?t=${Date.now()}`;
}

/**
 * Finds the avatars of boards.
 *
 * @param storage - File storage
 * @param boardIds - Board ids
 * @returns Public URL per board that has an avatar
 */
export async function boardAvatars(storage: FileStorage, boardIds: string[]): Promise<Record<string, string>> {
     const avatars: Record<string, string> = {};
     const ts = Date.now();
     await Promise.all(
          boardIds
               .filter((id) => /^[0-9a-f-]{36}$/i.test(id))
               .map(async (boardId) => {
                    const [name] = (await storage.list('avatars', `board-${boardId}`)).filter((n) => n.startsWith('avatar'));
                    if (name) avatars[boardId] = `${publicFileUrl('avatars', `board-${boardId}/${name}`)}?t=${ts}`;
               }),
     );
     return avatars;
}
