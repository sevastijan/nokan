/**
 * Screenshots of test results: upload by the tester (POST multipart { file, resultId, slot? })
 * and reading by the tester or a board member (GET ?path).
 *
 * @module app/api/testing/images
 */

import { fileResponse, formFile, formString, readForm, withUser } from '@/server/http/route';
import { getStorage } from '@/server/storage/storage';
import { addImage, readImage } from '@/server/testing/runs';

export const dynamic = 'force-dynamic';

/**
 * @param request - Incoming request
 * @returns The stored picture { url, slot }
 */
export async function POST(request: Request) {
     return withUser(
          'testing/images',
          async ({ db, user }) => {
               const form = await readForm(request);
               return addImage(db, user, getStorage(), { resultId: formString(form, 'resultId'), slot: formString(form, 'slot'), file: formFile(form) });
          },
          { tester: true },
     );
}

/**
 * @param request - Incoming request
 * @returns The picture
 */
export async function GET(request: Request) {
     return withUser(
          'testing/images',
          async ({ db, user }) => {
               const file = await readImage(db, user, getStorage(), new URL(request.url).searchParams.get('path') ?? '');
               return fileResponse(file.data, { fileName: file.fileName, contentType: file.contentType, download: false });
          },
          { tester: true },
     );
}
