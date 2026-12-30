/**
 * Pictures of newsletter issues. A mail client fetches a picture without a
 * session, so they live in their own public bucket (`newsletter-images`) under
 * an unguessable name and are served by GET /api/files. Only PNG and JPG are
 * taken, recognised by their first bytes (not by name or declared type), each
 * with a description for people who do not see pictures.
 *
 * @module server/newsletter/images
 */

import { randomUUID } from 'node:crypto';
import type { Db } from '@/server/db/client';
import type { CurrentUser } from '@/server/auth/current-user';
import { getAppUrl } from '@/app/lib/oauth/config';
import { ISSUE_CONTENT_LIMITS } from '@/lib/newsletterIssueContent';
import { badRequest } from '@/server/rpc/errors';
import { publicFileUrl, type FileStorage } from '@/server/storage/storage';
import { assertListRole } from './lists';

/** Largest picture of an issue. */
export const MAX_ISSUE_IMAGE_BYTES = 2 * 1024 * 1024;

/** First bytes of the accepted formats and the extension each is stored under. */
const SIGNATURES: ReadonlyArray<{ extension: '.png' | '.jpg'; bytes: readonly number[] }> = [
     { extension: '.png', bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
     { extension: '.jpg', bytes: [0xff, 0xd8, 0xff] },
];

/**
 * @param data - File contents.
 * @returns Extension of the recognised format, or null for anything but PNG and JPG.
 */
export function issueImageExtension(data: Uint8Array): '.png' | '.jpg' | null {
     return SIGNATURES.find((s) => s.bytes.every((byte, i) => data[i] === byte))?.extension ?? null;
}

/**
 * Stores a picture for the issues of a list (senders).
 *
 * @param deps - Database, storage and caller.
 * @param input - List, description and file from the form.
 * @returns Absolute address of the picture and its trimmed description.
 * @throws RpcError 400 for a missing description, a file over 2 MB or one that is not PNG or JPG.
 */
export async function uploadIssueImage({ db, storage, user }: { db: Db; storage: FileStorage; user: CurrentUser }, input: { listId: string; alt: string; file: File | null }): Promise<{ url: string; alt: string }> {
     const list = await assertListRole(db, user, input.listId, 'sender');
     const alt = input.alt.trim();
     if (!alt || alt.length > ISSUE_CONTENT_LIMITS.alt) throw badRequest(`Dodaj opis zdjęcia (najwyżej ${ISSUE_CONTENT_LIMITS.alt} znaków)`);
     if (!input.file || input.file.size === 0) throw badRequest('Wybierz plik ze zdjęciem');
     if (input.file.size > MAX_ISSUE_IMAGE_BYTES) throw badRequest('Zdjęcie jest za duże: najwyżej 2 MB');
     const data = new Uint8Array(await input.file.arrayBuffer());
     const extension = issueImageExtension(data);
     if (!extension) throw badRequest('Zdjęcie musi być plikiem PNG albo JPG');
     const filePath = `${list.id}/${randomUUID()}${extension}`;
     await storage.write('newsletter-images', filePath, data);
     return { url: `${getAppUrl()}${publicFileUrl('newsletter-images', filePath)}`, alt };
}
