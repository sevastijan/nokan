/**
 * Images pasted into a wiki page (POST multipart { file }).
 *
 * @module app/api/docs/upload
 */

import { NextRequest } from 'next/server';
import { withUser, readForm, formFile } from '@/server/http/route';
import { getStorage } from '@/server/storage/storage';
import { uploadWikiImage } from '@/server/services/uploads';

export const dynamic = 'force-dynamic';

/**
 * @param request - Incoming request
 * @returns { url }
 */
export async function POST(request: NextRequest) {
     return withUser('docs/upload', async ({ db, user }) => {
          const form = await readForm(request);
          return { url: await uploadWikiImage({ db, user, storage: getStorage() }, formFile(form)) };
     });
}
