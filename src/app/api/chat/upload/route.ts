/**
 * Chat attachments: upload (POST) and download (GET), for channel members only.
 *
 * @module app/api/chat/upload
 */

import { NextRequest } from 'next/server';
import { withUser, readForm, formFile, formString, fileResponse } from '@/server/http/route';
import { getStorage } from '@/server/storage/storage';
import { serialize } from '@/server/db/serialize';
import { uploadChatAttachment, readChatAttachment } from '@/server/services/uploads';

export const dynamic = 'force-dynamic';

/**
 * POST multipart { file, channelId, messageId }: attaches a file to the caller's message.
 *
 * @param request - Incoming request
 * @returns { success, attachment }
 */
export async function POST(request: NextRequest) {
     return withUser('chat/upload', async ({ db, user }) => {
          const form = await readForm(request);
          const attachment = await uploadChatAttachment(
               { db, user, storage: getStorage() },
               { channelId: formString(form, 'channelId'), messageId: formString(form, 'messageId'), file: formFile(form) },
          );
          return { success: true, attachment: serialize('chat_attachments', attachment) };
     });
}

/**
 * GET ?filePath=...&action=download: streams the file.
 *
 * @param request - Incoming request
 * @returns File response
 */
export async function GET(request: NextRequest) {
     return withUser('chat/upload', async ({ db, user }) => {
          const params = request.nextUrl.searchParams;
          const file = await readChatAttachment({ db, user, storage: getStorage() }, params.get('filePath') ?? '');
          return fileResponse(file.data, { fileName: file.fileName, contentType: file.contentType, download: params.get('action') === 'download' });
     });
}
