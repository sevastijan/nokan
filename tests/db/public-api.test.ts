/**
 * Public tickets API through its routes, with real board API tokens: auth,
 * permissions, board scoping, idempotent intake, comments and attachments.
 *
 * @module tests/db/public-api
 */

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { useTestDatabase, createUser, createBoard, createTask, getDb } from './harness';
import { generateApiToken } from '@/app/lib/public-api/token-utils';
import { findTicketIdByExternalRef } from '@/app/lib/public-api/external-ref';
import * as boardRoute from '@/app/api/public/board/route';
import * as tickets from '@/app/api/public/tickets/route';
import * as ticket from '@/app/api/public/tickets/[id]/route';
import * as comments from '@/app/api/public/tickets/[id]/comments/route';
import * as attachments from '@/app/api/public/tickets/[id]/attachments/route';

useTestDatabase();

const dir = mkdtempSync(path.join(tmpdir(), 'nokan-public-'));
before(() => {
     process.env.STORAGE_DIR = dir;
});
after(() => rmSync(dir, { recursive: true, force: true }));

/**
 * Creates a board with columns, statuses and an API token.
 *
 * @param perms - Token permissions
 * @param extra - Token overrides (inactive, expired)
 * @returns Board, raw token and ids
 */
async function setup(perms = { read: true, write: true, delete: true }, extra: { is_active?: boolean; expires_at?: Date } = {}) {
     const owner = await createUser();
     const board = await createBoard(owner, { title: 'Support', columns: ['Backlog', 'Done'] });
     await getDb().statuses.deleteMany({ where: { board_id: board.id } });
     const s1 = await getDb().statuses.create({ data: { board_id: board.id, label: 'Nowe', color: '#111111', order_index: 0 } });
     const s2 = await getDb().statuses.create({ data: { board_id: board.id, label: 'Gotowe', color: '#222222', order_index: 1 } });
     await getDb().priorities.upsert({ where: { id: 'high' }, update: {}, create: { id: 'high', label: 'High', color: '#f00' } });
     const t = generateApiToken();
     await getDb().board_api_tokens.create({ data: { board_id: board.id, token_hash: t.hash, token_prefix: t.prefix, permissions: perms, ...extra } });
     return { owner, board, token: t.token, s1, s2 };
}

/**
 * @param token - Bearer token
 * @param url - Path and query
 * @param init - Method and JSON body (or FormData)
 * @returns Request
 */
function req(token: string | null, url: string, init: { method?: string; json?: unknown; form?: FormData } = {}): NextRequest {
     const headers: Record<string, string> = {};
     if (token) headers.Authorization = `Bearer ${token}`;
     if (init.json !== undefined) headers['Content-Type'] = 'application/json';
     return new NextRequest(`http://localhost${url}`, {
          method: init.method ?? 'GET',
          headers,
          body: init.form ?? (init.json !== undefined ? JSON.stringify(init.json) : undefined),
     });
}

/**
 * @param res - Response
 * @returns Status and parsed body
 */
async function read(res: Response): Promise<{ status: number; body: any }> {
     return { status: res.status, body: await res.json() };
}

const p = (id: string) => ({ params: Promise.resolve({ id }) });

test('auth: missing, unknown, revoked and expired tokens get 401; missing permission 403', async () => {
     const { token } = await setup({ read: true, write: false, delete: false });
     assert.equal((await tickets.GET(req(null, '/api/public/tickets'))).status, 401);
     assert.equal((await tickets.GET(req('nkn_live_' + 'x'.repeat(32), '/api/public/tickets'))).status, 401);
     assert.equal((await tickets.POST(req(token, '/api/public/tickets', { method: 'POST', json: { title: 'x' } }))).status, 403);

     const revoked = await setup(undefined, { is_active: false });
     assert.equal((await tickets.GET(req(revoked.token, '/api/public/tickets'))).status, 401);
     const expired = await setup(undefined, { expires_at: new Date('2020-01-01') });
     const res = await read(await tickets.GET(req(expired.token, '/api/public/tickets')));
     assert.equal(res.status, 401);
     assert.equal(res.body.error, 'Token has expired');
});

test('board info: columns in order, statuses, priorities, permissions', async () => {
     const { token, board } = await setup({ read: true, write: false, delete: false });
     const { status, body } = await read(await boardRoute.GET(req(token, '/api/public/board')));
     assert.equal(status, 200);
     assert.equal(body.data.id, board.id);
     assert.deepEqual(body.data.columns.map((c: any) => c.title), ['Backlog', 'Done']);
     assert.deepEqual(body.data.statuses.map((s: any) => s.label), ['Nowe', 'Gotowe']);
     assert.deepEqual(body.data.priorities.map((x: any) => x.label), ['High']);
     assert.deepEqual(body.data.permissions, { read: true, write: false, delete: false });
});

test('create: defaults to first column and status, priority by label; idempotent by external ref; validation', async () => {
     const { token, board } = await setup();
     const create = (json: unknown) => tickets.POST(req(token, '/api/public/tickets', { method: 'POST', json }));

     const first = await read(await create({ title: '  Klima nie chłodzi ', priority: 'high', external_source: 'frostbase', external_id: 'svc-1' }));
     assert.equal(first.status, 201);
     assert.equal(first.body.data.title, 'Klima nie chłodzi');
     assert.equal(first.body.data.priority, 'high');
     assert.equal(first.body.data.column_id, board.columnIds[0]);
     assert.equal(first.body.data.external_id, 'svc-1');

     const replay = await read(await create({ title: 'Other title', external_source: 'frostbase', external_id: 'svc-1' }));
     assert.equal(replay.status, 200);
     assert.equal(replay.body.data.id, first.body.data.id);
     assert.equal(replay.body.meta.idempotent_replay, true);

     // Concurrent retries create one ticket
     const burst = await Promise.all(Array.from({ length: 4 }, () => create({ title: 'race', external_source: 'frostbase', external_id: 'svc-2' })));
     assert.deepEqual(burst.map((r) => r.status).sort(), [200, 200, 200, 201]);
     assert.equal(await getDb().tasks.count({ where: { external_id: 'svc-2' } }), 1);

     assert.equal((await create({ title: '' })).status, 400);
     assert.equal((await create({ title: 'x', external_source: 'frostbase' })).status, 400);
     assert.equal((await create({ title: 'x', column_id: '00000000-0000-0000-0000-000000000000' })).status, 400);
     assert.equal((await create({ title: 'x', status_id: 'nope' })).status, 400);
     assert.equal((await tickets.POST(req(token, '/api/public/tickets', { method: 'POST', json: [1] }))).status, 400);

     assert.equal(await findTicketIdByExternalRef(getDb(), board.id, { source: 'frostbase', id: 'svc-1' }), first.body.data.id);
     assert.equal(await findTicketIdByExternalRef(getDb(), board.id, { source: 'other', id: 'svc-1' }), null);
});

test('list: top-level tickets of the token board only, newest first, filters and pagination', async () => {
     const { token, board, s2 } = await setup();
     const other = await setup();
     await createTask(other.board.id, other.board.columnIds[0], { title: 'foreign' });
     const a = await createTask(board.id, board.columnIds[0], { title: 'A', created_at: new Date('2026-01-01') });
     await createTask(board.id, board.columnIds[1], { title: 'B', created_at: new Date('2026-01-02'), status_id: s2.id, completed: true });
     await createTask(board.id, board.columnIds[0], { title: 'sub', parent_id: a });

     const all = await read(await tickets.GET(req(token, '/api/public/tickets')));
     assert.deepEqual(all.body.data.map((t: any) => t.title), ['B', 'A']);
     assert.equal(all.body.data[0].column.title, 'Done');
     assert.equal(all.body.data[0].status.label, 'Gotowe');
     assert.deepEqual(all.body.meta.pagination, { page: 1, limit: 50, total: 2, total_pages: 1 });

     const done = await read(await tickets.GET(req(token, '/api/public/tickets?completed=true')));
     assert.deepEqual(done.body.data.map((t: any) => t.title), ['B']);
     const col = await read(await tickets.GET(req(token, `/api/public/tickets?column_id=${board.columnIds[0]}`)));
     assert.deepEqual(col.body.data.map((t: any) => t.title), ['A']);
     const paged = await read(await tickets.GET(req(token, '/api/public/tickets?limit=1&page=2')));
     assert.deepEqual(paged.body.data.map((t: any) => t.title), ['A']);
     assert.equal(paged.body.meta.pagination.total_pages, 2);
});

test('get, update, delete: scoped to the board; update validates references and maps priority labels', async () => {
     const { token, board, s2 } = await setup();
     const other = await setup();
     const foreign = await createTask(other.board.id, other.board.columnIds[0], { title: 'foreign' });
     const id = await createTask(board.id, board.columnIds[0], { title: 'T' });
     await getDb().task_comments.create({ data: { task_id: id, content: 'team note', user_id: other.owner.id } });

     assert.equal((await ticket.GET(req(token, `/api/public/tickets/${foreign}`), p(foreign))).status, 404);
     assert.equal((await ticket.GET(req(token, '/api/public/tickets/bad'), p('bad'))).status, 404);
     const got = await read(await ticket.GET(req(token, `/api/public/tickets/${id}`), p(id)));
     assert.equal(got.body.data.comments[0].source, 'team');
     assert.equal(got.body.data.column.title, 'Backlog');

     const put = (json: unknown, tid = id) => ticket.PUT(req(token, `/api/public/tickets/${tid}`, { method: 'PUT', json }), p(tid));
     assert.equal((await put({ title: 'x' }, foreign)).status, 404);
     assert.equal((await put({})).status, 400);
     assert.equal((await put({ column_id: other.board.columnIds[0] })).status, 400);
     assert.equal((await put({ priority: 'Nope' })).status, 400);
     const updated = await read(await put({ column_id: board.columnIds[1], status_id: s2.id, completed: true, priority: 'HIGH' }));
     assert.equal(updated.status, 200);
     assert.equal(updated.body.data.column_id, board.columnIds[1]);
     assert.equal(updated.body.data.priority, 'high');
     assert.equal(updated.body.data.completed, true);

     assert.equal((await ticket.DELETE(req(token, `/api/public/tickets/${foreign}`, { method: 'DELETE' }), p(foreign))).status, 404);
     assert.equal((await ticket.DELETE(req(token, `/api/public/tickets/${id}`, { method: 'DELETE' }), p(id))).status, 200);
     assert.equal(await getDb().tasks.count({ where: { id } }), 0);
     assert.equal(await getDb().tasks.count({ where: { id: foreign } }), 1);
});

test('update: a column change into Done completes the ticket, out of Done reopens it, an explicit flag wins', async () => {
     const { token, board } = await setup();
     const id = await createTask(board.id, board.columnIds[0], { title: 'T' });
     const put = (json: unknown) => ticket.PUT(req(token, `/api/public/tickets/${id}`, { method: 'PUT', json }), p(id));
     assert.equal((await read(await put({ column_id: board.columnIds[1] }))).body.data.completed, true);
     assert.equal((await read(await put({ column_id: board.columnIds[0] }))).body.data.completed, false);
     assert.equal((await read(await put({ column_id: board.columnIds[1], completed: false }))).body.data.completed, false);
});

test('comments and attachments: API author shown by e-mail, files stored and listed, foreign tickets 404', async () => {
     const { token, board } = await setup();
     const other = await setup();
     const foreign = await createTask(other.board.id, other.board.columnIds[0]);
     const id = await createTask(board.id, board.columnIds[0]);

     const post = (json: unknown, tid = id) => comments.POST(req(token, `/api/public/tickets/${tid}/comments`, { method: 'POST', json }), p(tid));
     assert.equal((await post({ content: 'hi' })).status, 400);
     assert.equal((await post({ content: 'hi', author_email: 'a@b.c' }, foreign)).status, 404);
     const c = await read(await post({ content: ' Proszę o termin ', author_email: 'klient@x.pl' }));
     assert.equal(c.status, 201);
     assert.deepEqual(c.body.data.author, { name: 'klient@x.pl' });
     const list = await read(await comments.GET(req(token, `/api/public/tickets/${id}/comments`), p(id)));
     assert.deepEqual(list.body.data.map((x: any) => x.content), ['Proszę o termin']);

     const fd = new FormData();
     fd.append('file', new File(['%PDF'], 'protokol.pdf', { type: 'application/pdf' }));
     const up = await read(await attachments.POST(req(token, `/api/public/tickets/${id}/attachments`, { method: 'POST', form: fd }), p(id)));
     assert.equal(up.status, 201);
     assert.equal(up.body.data.file_name, 'protokol.pdf');
     assert.equal(up.body.data.file_size, 4);
     const fd2 = new FormData();
     fd2.append('file', new File(['x'], 'x.txt'));
     assert.equal((await attachments.POST(req(token, `/api/public/tickets/${foreign}/attachments`, { method: 'POST', form: fd2 }), p(foreign))).status, 404);
     const files = await read(await attachments.GET(req(token, `/api/public/tickets/${id}/attachments`), p(id)));
     assert.deepEqual(files.body.data.map((f: any) => f.mime_type), ['application/pdf']);
     const detail = await read(await ticket.GET(req(token, `/api/public/tickets/${id}`), p(id)));
     assert.equal(detail.body.data.attachments.length, 1);
     assert.equal(detail.body.data.comments[0].source, 'api');
});
