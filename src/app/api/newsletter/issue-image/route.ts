/**
 * Picture for a newsletter issue (POST multipart { file, listId, alt }); needs
 * the sender role in the list's space. Answers with the public https address
 * the mail will carry.
 *
 * @module app/api/newsletter/issue-image
 */

import { NextRequest } from 'next/server';
import { withUser, readForm, formFile, formString } from '@/server/http/route';
import { getStorage } from '@/server/storage/storage';
import { uploadIssueImage } from '@/server/newsletter/images';

export const dynamic = 'force-dynamic';

/**
 * @param request - Incoming request
 * @returns { url, alt }
 */
export async function POST(request: NextRequest) {
     return withUser('newsletter-issue-image', async ({ db, user }) => {
          const form = await readForm(request);
          return uploadIssueImage({ db, user, storage: getStorage() }, { listId: formString(form, 'listId'), alt: formString(form, 'alt'), file: formFile(form) });
     });
}
