/**
 * File routes: task attachments, chat attachments, task/wiki images, avatars
 * and the public file route, with their access rules. Files go to a temporary
 * STORAGE_DIR.
 *
 * @module tests/db/uploads
 */

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { useTestDatabase, call, createUser, createBoard, createTask, getDb } from './harness';
import { runAsUser, type CurrentUser } from '@/server/auth/current-user';
import { FileStorage, InvalidStoragePathError } from '@/server/storage/storage';
import * as upload from '@/app/api/upload/route';
import * as chatUpload from '@/app/api/chat/upload/route';
import * as taskImage from '@/app/api/upload-task-image/route';
import * as wikiImage from '@/app/api/docs/upload/route';
import * as avatar from '@/app/api/upload-avatar/route';
import * as boardAvatar from '@/app/api/upload-board-avatar/route';
import * as boardAvatars from '@/app/api/board-avatars/route';
import * as files from '@/app/api/files/[bucket]/[...path]/route';

useTestDatabase();

const dir = mkdtempSync(path.join(tmpdir(), 'nokan-storage-'));
before(() => {
     process.env.STORAGE_DIR = dir;
});
after(() => rmSync(dir, { recursive: true, force: true }));

/**
 * @param fields - Form fields; File values become file parts
 * @returns Multipart POST request
 */
function form(url: string, fields: Record<string, string | File>): NextRequest {
     const fd = new FormData();
     for (const [k, v] of Object.entries(fields)) fd.append(k, v);
     return new NextRequest(`http://localhost${url}`, { method: 'POST', body: fd });
}

/**
 * @param name - File name
 * @param type - MIME type
 * @param body - Contents
 * @returns File
 */
const file = (name: string, type: string, body = 'hello') => new File([body], name, { type });

/**
 * Runs a route handler as a user and parses the JSON answer.
 *
 * @param user - Caller (null = anonymous)
 * @param fn - Handler call
 * @returns Status and body
 */
async function as(user: CurrentUser | null, fn: () => Promise<Response>): Promise<{ status: number; body: any; res: Response }> {
     const res = await runAsUser(user, fn);
     const type = res.headers.get('content-type') ?? '';
     return { status: res.status, body: type.includes('json') ? await res.json() : await res.text(), res };
}

test('task attachments: upload, history entry, download, delete; strangers get 404; anonymous 401', async () => {
     const owner = await createUser({ name: 'Olga' });
     const stranger = await createUser();
     const board = await createBoard(owner);
     const task = await createTask(board.id, board.columnIds[0]);

     assert.equal((await as(null, () => upload.POST(form('/api/upload', { taskId: task, file: file('a.txt', 'text/plain') })))).status, 401);
     assert.equal((await as(stranger, () => upload.POST(form('/api/upload', { taskId: task, file: file('a.txt', 'text/plain') })))).status, 404);
     assert.equal((await as(owner, () => upload.POST(form('/api/upload', { taskId: task })))).status, 400);

     const up = await as(owner, () => upload.POST(form('/api/upload', { taskId: task, file: file('raport ż.txt', 'text/plain', 'content') })));
     assert.equal(up.status, 200);
     const att = up.body.attachment;
     assert.equal(att.file_name, 'raport ż.txt');
     assert.equal(att.file_size, 7);
     assert.ok(existsSync(path.join(dir, 'attachments', att.file_path)));
     const [snap] = await call<any[]>('getTaskSnapshots', task, owner);
     assert.deepEqual(snap.changed_fields, ['attachment_added']);

     const url = `http://localhost/api/upload?filePath=${encodeURIComponent(att.file_path)}&action=download`;
     const dl = await as(owner, () => upload.GET(new NextRequest(url)));
     assert.equal(dl.status, 200);
     assert.equal(dl.body, 'content');
     assert.match(dl.res.headers.get('content-disposition') ?? '', /^attachment;.*filename\*=UTF-8''raport%20%C5%BC\.txt/);
     assert.equal((await as(stranger, () => upload.GET(new NextRequest(url)))).status, 404);
     // A path that is not a recorded attachment is never read
     assert.equal((await as(owner, () => upload.GET(new NextRequest('http://localhost/api/upload?filePath=../../etc/passwd')))).status, 404);

     const del = (u: CurrentUser) => as(u, () => upload.DELETE(new NextRequest('http://localhost/api/upload', { method: 'DELETE', body: JSON.stringify({ attachmentId: att.id }) })));
     assert.equal((await del(stranger)).status, 404);
     assert.equal((await del(owner)).status, 200);
     assert.equal(await getDb().task_attachments.count(), 0);
     assert.ok(!existsSync(path.join(dir, 'attachments', att.file_path)));
});

test('chat attachments: only the author in a member channel uploads; only members download', async () => {
     const a = await createUser();
     const b = await createUser();
     const outsider = await createUser();
     const ch = await call<any>('createGroupChannel', { name: 'G', memberIds: [a.id, b.id], createdBy: a.id }, a);
     const msg = await call<any>('sendMessage', { channelId: ch.id, userId: a.id, content: 'see file' }, a);
     const send = (u: CurrentUser) => as(u, () => chatUpload.POST(form('/api/chat/upload', { channelId: ch.id, messageId: msg.id, file: file('x.pdf', 'application/pdf') })));

     assert.equal((await send(outsider)).status, 404);
     assert.equal((await send(b)).status, 403);
     const up = await send(a);
     assert.equal(up.status, 200);
     const url = `http://localhost/api/chat/upload?filePath=${encodeURIComponent(up.body.attachment.file_path)}`;
     const dl = await as(b, () => chatUpload.GET(new NextRequest(url)));
     assert.equal(dl.status, 200);
     assert.equal(dl.res.headers.get('content-type'), 'application/pdf');
     assert.equal((await as(outsider, () => chatUpload.GET(new NextRequest(url)))).status, 404);
     const messages = await call<any[]>('getChannelMessages', { channelId: ch.id }, a);
     assert.equal(messages[0].attachments[0].file_name, 'x.pdf');
});

test('task images: need task access, images only (no SVG), drafts skip the table; served publicly with safe headers', async () => {
     const owner = await createUser();
     const stranger = await createUser();
     const board = await createBoard(owner);
     const task = await createTask(board.id, board.columnIds[0]);
     const png = () => file('p.png', 'image/png', 'PNGDATA');

     assert.equal((await as(stranger, () => taskImage.POST(form('/api/upload-task-image', { taskId: task, file: png() })))).status, 404);
     assert.equal((await as(owner, () => taskImage.POST(form('/api/upload-task-image', { taskId: task, file: file('x.svg', 'image/svg+xml', '<svg/>') })))).status, 400);
     const up = await as(owner, () => taskImage.POST(form('/api/upload-task-image', { taskId: task, file: png() })));
     assert.equal(up.status, 200);
     assert.match(up.body.image.signed_url, /^\/api\/files\/task-images\//);
     assert.equal(await getDb().task_images.count(), 1);
     const draft = await as(owner, () => taskImage.POST(form('/api/upload-task-image', { file: png() })));
     assert.match(draft.body.image.signed_url, new RegExp(`/draft-images/${owner.id}/`));
     assert.equal(await getDb().task_images.count(), 1);

     const segments = up.body.image.signed_url.replace('/api/files/', '').split('/');
     const served = await files.GET(new Request('http://localhost'), { params: Promise.resolve({ bucket: segments[0], path: segments.slice(1) }) });
     assert.equal(served.status, 200);
     assert.equal(served.headers.get('content-type'), 'image/png');
     assert.equal(served.headers.get('x-content-type-options'), 'nosniff');
     assert.equal(await served.text(), 'PNGDATA');

     const priv = await files.GET(new Request('http://localhost'), { params: Promise.resolve({ bucket: 'attachments', path: ['task-attachments', 'x'] }) });
     assert.equal(priv.status, 404);
     const escape = await files.GET(new Request('http://localhost'), { params: Promise.resolve({ bucket: 'avatars', path: ['..', 'attachments', 'x'] }) });
     assert.equal(escape.status, 404);
});

test('avatars: user avatar replaces the old one; board avatar needs board access and is listed', async () => {
     const owner = await createUser();
     const stranger = await createUser();
     const board = await createBoard(owner);

     const first = await as(owner, () => avatar.POST(form('/api/upload-avatar', { file: file('me.jpg', 'image/jpeg') })));
     assert.match(first.body.publicUrl, new RegExp(`^/api/files/avatars/${owner.id}/avatar\\.jpg\\?t=`));
     await as(owner, () => avatar.POST(form('/api/upload-avatar', { file: file('me.png', 'image/png') })));
     assert.deepEqual(await new FileStorage(dir).list('avatars', owner.id), ['avatar.png']);

     assert.equal((await as(stranger, () => boardAvatar.POST(form('/api/upload-board-avatar', { boardId: board.id, file: file('b.png', 'image/png') })))).status, 404);
     const up = await as(owner, () => boardAvatar.POST(form('/api/upload-board-avatar', { boardId: board.id, file: file('b.png', 'image/png') })));
     assert.match(up.body.url, new RegExp(`/api/files/avatars/board-${board.id}/avatar\\.png`));

     const req = new NextRequest('http://localhost/api/board-avatars', { method: 'POST', body: JSON.stringify({ boardIds: [board.id, '../x', 42] }) });
     const listed = await as(owner, () => boardAvatars.POST(req));
     assert.deepEqual(Object.keys(listed.body.avatars), [board.id]);
});

test('wiki images: signed-in users only, stored in the public wiki bucket', async () => {
     const me = await createUser();
     assert.equal((await as(null, () => wikiImage.POST(form('/api/docs/upload', { file: file('w.png', 'image/png') })))).status, 401);
     const up = await as(me, () => wikiImage.POST(form('/api/docs/upload', { file: file('w.png', 'image/png') })));
     assert.match(up.body.url, /^\/api\/files\/wiki-images\/wiki\//);
});

test('storage refuses paths that leave their bucket', () => {
     const s = new FileStorage(dir);
     assert.throws(() => s.resolve('avatars', '../attachments/x'), InvalidStoragePathError);
     assert.throws(() => s.resolve('avatars', '/etc/passwd'), InvalidStoragePathError);
     assert.throws(() => s.resolve('avatars', ''), InvalidStoragePathError);
});
