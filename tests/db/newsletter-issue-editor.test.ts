/**
 * Editor of a newsletter issue (NG-115): the preview of a draft is the HTML
 * that the test mail and the real mails carry, switching the template keeps
 * the fields, a draft moves between lists of one space, a sent issue cannot be
 * changed, and pictures for mails (PNG or JPG up to 2 MB with a description)
 * get an address that works without signing in. No real mail leaves: Resend is
 * a stub.
 *
 * @module tests/db/newsletter-issue-editor
 */

import { test, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { useTestDatabase, call, expectStatus, createUser, getDb } from './harness';
import { runAsUser, type CurrentUser } from '@/server/auth/current-user';
import * as issueImage from '@/app/api/newsletter/issue-image/route';
import * as files from '@/app/api/files/[bucket]/[...path]/route';

useTestDatabase();
process.env.NEXTAUTH_SECRET ??= 'test-secret-for-outreach';

const dir = mkdtempSync(path.join(tmpdir(), 'nokan-newsletter-images-'));
const realAppUrl = process.env.NEXT_PUBLIC_APP_URL;
before(() => {
     process.env.STORAGE_DIR = dir;
     process.env.NEXT_PUBLIC_APP_URL = 'https://nokan.example';
});
after(() => {
     rmSync(dir, { recursive: true, force: true });
     if (realAppUrl === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
     else process.env.NEXT_PUBLIC_APP_URL = realAppUrl;
});

/** Calls made to Resend. */
let calls: Array<{ url: string; body: any }> = [];
const realFetch = globalThis.fetch;
beforeEach(() => {
     calls = [];
     globalThis.fetch = (async (url: string, init: RequestInit) => {
          const body = JSON.parse(String(init.body));
          calls.push({ url: String(url), body });
          const data = Array.isArray(body) ? { data: body.map((_: unknown, i: number) => ({ id: `re-${calls.length}-${i}` })) } : { id: `re-${calls.length}` };
          return new Response(JSON.stringify(data), { status: 200 });
     }) as typeof fetch;
});
afterEach(() => {
     globalThis.fetch = realFetch;
});

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82]);
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0]);
const GIF = new TextEncoder().encode('GIF89a-not-allowed');

const CONTENT = {
     heading: 'Klient otworzył ofertę trzy razy i milczy.',
     rows: [{ title: 'Oferta dostarczona', aside: 'pon. 14:12' }, { title: 'Trzecie otwarcie', aside: 'wt. 19:05', alert: true }],
     closing: 'Trzecie wejście to dobry moment, żeby zadzwonić.',
     button: { label: 'Zobacz, co widzi klient', url: 'https://frostbase.pl/oferta' },
     signature: { name: 'Sebastian', role: 'FrostBase' },
};

/**
 * Space with an owner, a sender, a viewer, two lists and a draft on the first.
 *
 * @param subscribers - Subscribers of the first list.
 * @returns Fixtures.
 */
async function setup(subscribers = 3) {
     const owner = await createUser({ role: 'OWNER' });
     const sender = await createUser();
     const viewer = await createUser();
     const ws = await call<any>('createOutreachWorkspace', { name: `FrostBase ${Math.random()}`, privacy_url: 'https://frostbase.pl/prywatnosc', legal_footer: 'INTR Sp. z o.o.' }, owner);
     await call('addOutreachMember', { workspaceId: ws.id, email: sender.email, role: 'sender' }, owner);
     await call('addOutreachMember', { workspaceId: ws.id, email: viewer.email, role: 'viewer' }, owner);
     const list = await call<any>('createNewsletterList', { workspaceId: ws.id, data: { name: 'Newsletter FrostBase', from_name: 'FrostBase', from_email: 'hej@frostbase.pl' } }, owner);
     const other = await call<any>('createNewsletterList', { workspaceId: ws.id, data: { name: 'Zgody z kampanii', from_name: 'FrostBase', from_email: 'hej@frostbase.pl' } }, owner);
     await call('saveNewsletterResendKey', { workspaceId: ws.id, apiKey: 're_test_1234567890abcdef' }, owner);
     if (subscribers) await call('importNewsletterSubscribers', { listId: list.id, consentText: 'formularz na frostbase.pl', rows: Array.from({ length: subscribers }, (_, i) => ({ email: `p${i}@example.com` })) }, sender);
     const { id } = await call<any>('createNewsletterIssue', { listId: list.id, subject: 'Klient milczy' }, sender);
     return { owner, sender, viewer, ws, list, other, issueId: id };
}

/**
 * @param fields - Form fields; File values become file parts.
 * @returns Multipart POST to the picture route.
 */
function form(fields: Record<string, string | File>): NextRequest {
     const fd = new FormData();
     for (const [k, v] of Object.entries(fields)) fd.append(k, v);
     return new NextRequest('http://localhost/api/newsletter/issue-image', { method: 'POST', body: fd });
}

/**
 * Uploads a picture as a user.
 *
 * @param user - Caller (null = anonymous).
 * @param fields - Form fields.
 * @returns Status and parsed body.
 */
async function upload(user: CurrentUser | null, fields: Record<string, string | File>): Promise<{ status: number; body: any }> {
     const res = await runAsUser(user, () => issueImage.POST(form(fields)));
     return { status: res.status, body: await res.json() };
}

/**
 * @param html - Mail.
 * @returns The mail with every unsubscribe link replaced by one placeholder.
 */
const withoutUnsubscribe = (html: string): string => html.replace(/https:\/\/nokan\.example\/n\/u\/[^"\s<)]+/g, 'UNSUBSCRIBE');

test('issue editor: the preview of what is typed is the HTML of the test mail and of the sent mails', async () => {
     const { sender, list, issueId } = await setup(2);
     const draft = { subject: 'Klient otworzył ofertę', preheader: 'Trzecie wejście', body: 'Gdy wysyłasz **PDF**, nie wiesz, czy ktoś go otworzył.', template: 'feature', content: CONTENT };

     // Before anything is saved the preview already shows the draft
     const typed = await call<any>('previewNewsletterIssue', { listId: list.id, id: issueId, draft }, sender);
     assert.equal(typed.recipients, 2);
     assert.equal(typed.subject, 'Klient otworzył ofertę');
     assert.match(typed.html, /Klient otworzył ofertę trzy razy i milczy\./);
     assert.match(typed.html, /<strong>PDF<\/strong>/);
     assert.equal((await call<any>('getNewsletterIssue', { listId: list.id, id: issueId }, sender)).template, null);

     await call('updateNewsletterIssue', { listId: list.id, id: issueId, data: draft }, sender);
     const saved = await call<any>('previewNewsletterIssue', { listId: list.id, id: issueId }, sender);
     assert.equal(saved.html, typed.html);
     assert.equal(saved.text, typed.text);

     await call('sendNewsletterTest', { listId: list.id, id: issueId }, sender);
     assert.equal(calls[0].body.html, typed.html);
     assert.equal(calls[0].body.text, typed.text);

     calls = [];
     await call('sendNewsletterIssue', { listId: list.id, id: issueId }, sender);
     const mails = calls.flatMap((c) => (Array.isArray(c.body) ? c.body : []));
     assert.equal(mails.length, 2);
     for (const mail of mails) assert.equal(withoutUnsubscribe(mail.html), withoutUnsubscribe(typed.html));
});

test('issue editor: a draft preview refuses values the save would refuse, and ignores a draft once sent', async () => {
     const { sender, viewer, list, issueId } = await setup(1);
     await expectStatus(call('previewNewsletterIssue', { listId: list.id, id: issueId, draft: { template: 'nieznany' } }, sender), 400);
     await expectStatus(call('previewNewsletterIssue', { listId: list.id, id: issueId, draft: { body: 'x'.repeat(50_001) } }, sender), 400);
     await expectStatus(call('previewNewsletterIssue', { listId: list.id, id: issueId, draft: { subject: 'x' } }, viewer), 403);
     // A field with a problem is left out of the preview, as it would be left out of a mail
     const lenient = await call<any>('previewNewsletterIssue', { listId: list.id, id: issueId, draft: { template: 'feature', body: 'Treść', content: { heading: 'Nagłówek', button: { label: 'Klik', url: 'javascript:alert(1)' } } } }, sender);
     assert.match(lenient.html, /Nagłówek/);
     assert.ok(!lenient.html.includes('javascript:'));

     await call('updateNewsletterIssue', { listId: list.id, id: issueId, data: { body: 'Wysłana treść' } }, sender);
     await call('sendNewsletterIssue', { listId: list.id, id: issueId }, sender);
     const after = await call<any>('previewNewsletterIssue', { listId: list.id, id: issueId, draft: { body: 'Podmieniona treść' } }, sender);
     assert.match(after.html, /Wysłana treść/);
     assert.ok(!after.html.includes('Podmieniona'));
});

test('issue editor: switching the template there and back keeps the fields on the server', async () => {
     const { sender, list, issueId } = await setup(0);
     await call('updateNewsletterIssue', { listId: list.id, id: issueId, data: { template: 'presentation', content: CONTENT } }, sender);
     await call('updateNewsletterIssue', { listId: list.id, id: issueId, data: { template: 'reminder' } }, sender);
     let issue = await call<any>('getNewsletterIssue', { listId: list.id, id: issueId }, sender);
     assert.equal(issue.template, 'reminder');
     assert.deepEqual(issue.content, CONTENT);
     // "reminder" has no signature in the mail, but it is not lost
     assert.ok(!(await call<any>('previewNewsletterIssue', { listId: list.id, id: issueId }, sender)).html.includes('Sebastian'));
     await call('updateNewsletterIssue', { listId: list.id, id: issueId, data: { template: 'presentation' } }, sender);
     issue = await call<any>('getNewsletterIssue', { listId: list.id, id: issueId }, sender);
     assert.deepEqual(issue.content, CONTENT);
     assert.ok((await call<any>('previewNewsletterIssue', { listId: list.id, id: issueId }, sender)).html.includes('Sebastian'));
});

test('issue editor: a draft moves to another list of the same space only', async () => {
     const { sender, list, other, issueId } = await setup(2);
     const foreign = await setup(0);
     await call('addOutreachMember', { workspaceId: foreign.ws.id, email: sender.email, role: 'sender' }, foreign.owner);

     await expectStatus(call('updateNewsletterIssue', { listId: list.id, id: issueId, data: { list_id: foreign.list.id } }, sender), 400);
     await expectStatus(call('updateNewsletterIssue', { listId: list.id, id: issueId, data: { list_id: 'nie-ma-takiej' } }, sender), 400);

     await call('updateNewsletterIssue', { listId: list.id, id: issueId, data: { list_id: other.id } }, sender);
     await expectStatus(call('getNewsletterIssue', { listId: list.id, id: issueId }, sender), 404);
     const moved = await call<any>('getNewsletterIssue', { listId: other.id, id: issueId }, sender);
     assert.equal(moved.subject, 'Klient milczy');
     assert.equal((await call<any>('previewNewsletterIssue', { listId: other.id, id: issueId }, sender)).recipients, 0);
});

test('issue editor: a sent issue cannot be changed or moved; a viewer cannot send', async () => {
     const { sender, viewer, list, other, issueId } = await setup(1);
     await call('updateNewsletterIssue', { listId: list.id, id: issueId, data: { body: 'Treść', template: 'feature', content: CONTENT } }, sender);
     await expectStatus(call('sendNewsletterIssue', { listId: list.id, id: issueId }, viewer), 403);
     await expectStatus(call('sendNewsletterTest', { listId: list.id, id: issueId }, viewer), 403);
     await expectStatus(call('getNewsletterIssue', { listId: list.id, id: issueId }, viewer), 403);
     assert.equal(calls.length, 0);

     await call('sendNewsletterIssue', { listId: list.id, id: issueId }, sender);
     for (const data of [{ subject: 'Inny' }, { body: 'Inna' }, { template: 'reminder' }, { content: {} }, { list_id: other.id }]) {
          await expectStatus(call('updateNewsletterIssue', { listId: list.id, id: issueId, data }, sender), 400);
     }
     const issue = await call<any>('getNewsletterIssue', { listId: list.id, id: issueId }, sender);
     assert.equal(issue.subject, 'Klient milczy');
     assert.equal(issue.template, 'feature');
     assert.deepEqual(issue.content, CONTENT);
});

test('issue pictures: PNG and JPG up to 2 MB with a description; the address works without signing in', async () => {
     const { sender, list, issueId } = await setup(1);
     const png = await upload(sender, { listId: list.id, alt: '  Oferta w telefonie klienta ', file: new File([PNG], 'Zrzut ekranu.PNG', { type: 'image/png' }) });
     assert.equal(png.status, 200);
     assert.equal(png.body.alt, 'Oferta w telefonie klienta');
     assert.match(png.body.url, new RegExp(`^https://nokan\\.example/api/files/newsletter-images/${list.id}/[0-9a-f-]{36}\\.png$`));

     const jpg = await upload(sender, { listId: list.id, alt: 'Zdjęcie', file: new File([JPG], 'foto.jpeg', { type: 'image/jpeg' }) });
     assert.equal(jpg.status, 200);
     assert.match(jpg.body.url, /\.jpg$/);

     // Nobody is signed in: the mail client of a subscriber fetches the picture like this
     const segments = new URL(png.body.url).pathname.replace('/api/files/', '').split('/');
     const served = await runAsUser(null, () => files.GET(new Request(png.body.url), { params: Promise.resolve({ bucket: segments[0], path: segments.slice(1) }) }));
     assert.equal(served.status, 200);
     assert.equal(served.headers.get('content-type'), 'image/png');
     assert.equal(served.headers.get('x-content-type-options'), 'nosniff');
     assert.deepEqual(new Uint8Array(await served.arrayBuffer()), PNG);

     // The address is accepted as the picture of an issue and reaches the mail with its description
     await call('updateNewsletterIssue', { listId: list.id, id: issueId, data: { body: 'Treść', template: 'feature', content: { image: { url: png.body.url, alt: png.body.alt } } } }, sender);
     const preview = await call<any>('previewNewsletterIssue', { listId: list.id, id: issueId }, sender);
     assert.ok(preview.html.includes(`<img src="${png.body.url}" alt="Oferta w telefonie klienta"`));

     // Task files stay private: the public route does not serve their bucket
     const priv = await files.GET(new Request('http://localhost'), { params: Promise.resolve({ bucket: 'attachments', path: ['task-attachments', 'x'] }) });
     assert.equal(priv.status, 404);
});

test('issue pictures: other files, big files, a missing description and people without the sender role are refused by the server', async () => {
     const { sender, viewer, list } = await setup(0);
     const stranger = await createUser();
     const ok = { listId: list.id, alt: 'Opis' };
     const refused = async (user: CurrentUser | null, fields: Record<string, string | File>, status: number, message?: RegExp) => {
          const res = await upload(user, fields);
          assert.equal(res.status, status, JSON.stringify(res.body));
          if (message) assert.match(res.body.error, message);
     };

     await refused(sender, { ...ok, file: new File([GIF], 'anim.gif', { type: 'image/gif' }) }, 400, /PNG albo JPG/);
     // The name and the declared type do not decide: the content does
     await refused(sender, { ...ok, file: new File([GIF], 'udaje.png', { type: 'image/png' }) }, 400, /PNG albo JPG/);
     await refused(sender, { ...ok, file: new File(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], 'x.svg', { type: 'image/svg+xml' }) }, 400, /PNG albo JPG/);
     await refused(sender, { ...ok, file: new File(['%PDF-1.7'], 'oferta.pdf', { type: 'application/pdf' }) }, 400, /PNG albo JPG/);

     const big = new Uint8Array(2 * 1024 * 1024 + 1);
     big.set(PNG);
     await refused(sender, { ...ok, file: new File([big], 'duze.png', { type: 'image/png' }) }, 400, /2 MB/);
     const limit = new Uint8Array(2 * 1024 * 1024);
     limit.set(PNG);
     assert.equal((await upload(sender, { ...ok, file: new File([limit], 'rowno.png', { type: 'image/png' }) })).status, 200);

     await refused(sender, { listId: list.id, alt: '   ', file: new File([PNG], 'a.png', { type: 'image/png' }) }, 400, /opis/i);
     await refused(sender, { listId: list.id, file: new File([PNG], 'a.png', { type: 'image/png' }) }, 400, /opis/i);
     await refused(sender, { ...ok, alt: 'x'.repeat(201), file: new File([PNG], 'a.png', { type: 'image/png' }) }, 400, /opis/i);
     await refused(sender, ok, 400);

     await refused(null, { ...ok, file: new File([PNG], 'a.png', { type: 'image/png' }) }, 401);
     await refused(viewer, { ...ok, file: new File([PNG], 'a.png', { type: 'image/png' }) }, 403);
     // Somebody outside the space does not learn that the list exists
     await refused(stranger, { ...ok, file: new File([PNG], 'a.png', { type: 'image/png' }) }, 404);
     assert.equal(await getDb().newsletter_issues.count(), 1);
});
