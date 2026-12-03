/**
 * A board's avatar (POST multipart { file, boardId }); needs access to the board.
 *
 * @module app/api/upload-board-avatar
 */

import { NextRequest } from 'next/server';
import { withUser, readForm, formFile, formString } from '@/server/http/route';
import { getStorage } from '@/server/storage/storage';
import { uploadBoardAvatar } from '@/server/services/uploads';

export const dynamic = 'force-dynamic';

/**
 * @param request - Incoming request
 * @returns { url }
 */
export async function POST(request: NextRequest) {
     return withUser('upload-board-avatar', async ({ db, user }) => {
          const form = await readForm(request);
          return { url: await uploadBoardAvatar({ db, user, storage: getStorage() }, { boardId: formString(form, 'boardId'), file: formFile(form) }) };
     });
}
