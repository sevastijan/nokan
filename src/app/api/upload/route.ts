/**
 * Task attachments: upload (POST), delete (DELETE) and download (GET).
 * Every operation needs access to the task's board.
 *
 * @module app/api/upload
 */

import { NextRequest } from 'next/server';
import { withUser, readForm, formFile, formString, fileResponse } from '@/server/http/route';
import { getStorage } from '@/server/storage/storage';
import { serialize } from '@/server/db/serialize';
import { uploadTaskAttachment, deleteTaskAttachment, readTaskAttachment } from '@/server/services/uploads';

export const dynamic = 'force-dynamic';

/**
 * POST multipart { file, taskId }: stores the attachment.
 *
 * @param request - Incoming request
 * @returns { success, attachment }
 */
export async function POST(request: NextRequest) {
     return withUser('upload', async ({ db, user }) => {
          const form = await readForm(request);
          const attachment = await uploadTaskAttachment({ db, user, storage: getStorage() }, { taskId: formString(form, 'taskId'), file: formFile(form) });
          return { success: true, attachment: serialize('task_attachments', attachment), message: 'File uploaded successfully' };
     });
}

/**
 * DELETE JSON { attachmentId }: removes the attachment and its file.
 *
 * @param request - Incoming request
 * @returns { success }
 */
export async function DELETE(request: NextRequest) {
     return withUser('upload', async ({ db, user }) => {
          const body = (await request.json().catch(() => ({}))) as { attachmentId?: unknown };
          await deleteTaskAttachment({ db, user, storage: getStorage() }, typeof body.attachmentId === 'string' ? body.attachmentId : '');
          return { success: true, message: 'Attachment deleted successfully' };
     });
}

/**
 * GET ?filePath=...&action=download: streams the file (inline unless action=download).
 *
 * @param request - Incoming request
 * @returns File response
 */
export async function GET(request: NextRequest) {
     return withUser('upload', async ({ db, user }) => {
          const params = request.nextUrl.searchParams;
          const file = await readTaskAttachment({ db, user, storage: getStorage() }, params.get('filePath') ?? '');
          return fileResponse(file.data, { fileName: file.fileName, contentType: file.contentType, download: params.get('action') === 'download' });
     });
}
