/**
 * The signed-in user's avatar (POST multipart { file }).
 *
 * @module app/api/upload-avatar
 */

import { NextRequest } from 'next/server';
import { withUser, readForm, formFile } from '@/server/http/route';
import { getStorage } from '@/server/storage/storage';
import { uploadUserAvatar } from '@/server/services/uploads';

export const dynamic = 'force-dynamic';

/**
 * @param request - Incoming request
 * @returns { success, publicUrl }
 */
export async function POST(request: NextRequest) {
     return withUser('upload-avatar', async ({ db, user }) => {
          const form = await readForm(request);
          return { success: true, publicUrl: await uploadUserAvatar({ db, user, storage: getStorage() }, formFile(form)) };
     });
}
