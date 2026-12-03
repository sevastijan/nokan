/**
 * Images pasted into a task description (POST multipart { file, taskId? }).
 *
 * @module app/api/upload-task-image
 */

import { NextRequest } from 'next/server';
import { withUser, readForm, formFile, formString } from '@/server/http/route';
import { getStorage } from '@/server/storage/storage';
import { serialize } from '@/server/db/serialize';
import { uploadTaskImage } from '@/server/services/uploads';

export const dynamic = 'force-dynamic';

/**
 * @param request - Incoming request
 * @returns { success, image } with the public URL as image.signed_url
 */
export async function POST(request: NextRequest) {
     return withUser('upload-task-image', async ({ db, user }) => {
          const form = await readForm(request);
          const image = await uploadTaskImage({ db, user, storage: getStorage() }, { taskId: formString(form, 'taskId'), file: formFile(form) });
          return { success: true, image: serialize('task_images', image) };
     });
}
