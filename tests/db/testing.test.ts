/**
 * Manual tests: reading scenarios from documents, inviting a tester, what a tester
 * account can reach, results with screenshots and cards made from failures.
 *
 * @module tests/db/testing
 */

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { useTestDatabase, call, expectStatus, createUser, createBoard, getDb } from './harness';
import { markdownToBlocks } from '@/app/lib/mcp/markdown-blocks';
import { NokanRepository } from '@/app/lib/mcp/repository';
import { runAsUser, type CurrentUser } from '@/server/auth/current-user';
import { createRun, type NewRunInput } from '@/server/testing/runs';
import type { OwnerTestRun, TestOverview, TestRunDetail, TestRunSummary } from '@/app/types/testingTypes';
import * as images from '@/app/api/testing/images/route';
import * as upload from '@/app/api/upload/route';
import * as realtime from '@/app/api/realtime/route';

useTestDatabase();

const dir = mkdtempSync(path.join(tmpdir(), 'nokan-testing-'));
before(() => {
     process.env.STORAGE_DIR = dir;
});
after(() => rmSync(dir, { recursive: true, force: true }));

const PAGE = `
Wstęp, który nie jest scenariuszem.

- [ ] Zwykłe zadanie do odhaczenia

## Klienci

- [ ] **KL-01 · P1 · Dodaj klienta** (Biuro)
  - **Zanim zaczniesz:** zaloguj się.
  1. Kliknij **Dodaj klienta**.
  2. W pole **Nazwa** wpisz \`Jan Testowy\`.
  - **Zrzut ekranu:** lista z nowym klientem
  3. Kliknij **Zapisz**.
  - **Ma być:** na liście jest **Jan Testowy**.
- [ ] **KL-02 · P2 · Usuń klienta**
  1. Kliknij **Usuń**.
  - **Ma być:** klienta nie ma.

## Moduł prywatny: tajne

- [ ] **RE-01 · P1 · Tajna rzecz**
  1. Otwórz.
  - **Ma być:** działa.
`;

/** Board with imported scenarios and two people. */
async function seed() {
     const owner = await createUser({ email: 'owner@example.com', name: 'Ola', role: 'OWNER' });
     const stranger = await createUser({ email: 'obcy@example.com' });
     const board = await createBoard(owner, { title: 'Produkt', columns: ['Backlog', 'Done'] });
     const db = getDb();
     const root = await db.wiki_pages.create({ data: { board_id: board.id, title: 'Scenariusze', content: [], created_by: owner.id } });
     const page = await db.wiki_pages.create({ data: { board_id: board.id, parent_id: root.id, title: '1. Web: scenariusze testowe', content: markdownToBlocks(PAGE) as never, created_by: owner.id } });
     await call('importTestScenarios', { board_id: board.id, page_id: root.id }, owner);
     const input: NewRunInput = { board_id: board.id, email: 'Tester@Example.com', title: 'Przed wydaniem', instructions: 'Adres: example.com', sections: [{ part: 'Web', section: 'Klienci' }], max_priority: 3 };
     return { db, owner, stranger, board, root, page, input };
}

/** Run with an accepted invitation. */
async function invited() {
     const s = await seed();
     const mails: string[] = [];
     const { run } = await createRun(s.db, s.owner, s.input, async (mail) => {
          mails.push(mail.html);
          return {};
     });
     const token = run.invite_url!.split('/').pop()!;
     await call('registerTester', { token, name: 'Tomek', password: 'haslo-testera' }, null);
     const row = await s.db.users.findUniqueOrThrow({ where: { email: 'tester@example.com' } });
     const tester: CurrentUser = { id: row.id, email: row.email, name: row.name, role: row.role as CurrentUser['role'] };
     await call('acceptTestInvite', token, tester);
     return { ...s, run, token, tester, mails };
}

/** @returns Multipart upload of a picture */
function picture(resultId: string, slot?: string, type = 'image/png'): Request {
     const form = new FormData();
     form.append('file', new File(['obraz'], 'a.png', { type }));
     form.append('resultId', resultId);
     if (slot) form.append('slot', slot);
     return new Request('http://localhost/api/testing/images', { method: 'POST', body: form });
}

test('scenarios are read from the documents with steps, values and screenshot places', async () => {
     const { db, owner, board } = await seed();
     const overview = await call<TestOverview>('getTestOverview', board.id, owner);
     assert.deepEqual(overview.sections, [
          { part: 'Web', section: 'Klienci', internal: false, counts: [1, 1, 0] },
          { part: 'Web', section: 'Moduł prywatny: tajne', internal: true, counts: [1, 0, 0] },
     ]);
     const c = await db.test_cases.findFirstOrThrow({ where: { code: 'KL-01' } });
     assert.equal(c.role, 'Biuro');
     assert.equal(c.before, 'Zaloguj się.');
     assert.deepEqual(c.steps, ['Kliknij **Dodaj klienta**.', 'W pole **Nazwa** wpisz `Jan Testowy`.', 'Zrzut ekranu: lista z nowym klientem', 'Kliknij **Zapisz**.']);
     assert.equal(c.expected, 'Na liście jest **Jan Testowy**.');
});

test('a second import updates by code and switches missing scenarios off', async () => {
     const { db, owner, board, root, page } = await seed();
     await db.wiki_pages.update({ where: { id: page.id }, data: { content: markdownToBlocks('## Klienci\n\n- [ ] **KL-01 · P2 · Nowy tytuł**\n  1. Kliknij.\n  - **Ma być:** jest.') as never } });
     assert.deepEqual(await call('importTestScenarios', { board_id: board.id, page_id: root.id }, owner), { count: 1 });
     const cases = await db.test_cases.findMany({ orderBy: { code: 'asc' } });
     assert.deepEqual(cases.map((c) => [c.code, c.title, c.active]), [['KL-01', 'Nowy tytuł', true], ['KL-02', 'Usuń klienta', false], ['RE-01', 'Tajna rzecz', false]]);
});

test('only board members reach scenarios and runs', async () => {
     const { owner, stranger, board, root, run } = await invited();
     await expectStatus(call('getTestOverview', board.id, stranger), 404);
     await expectStatus(call('importTestScenarios', { board_id: board.id, page_id: root.id }, stranger), 404);
     await expectStatus(call('getTestRun', run.id, stranger), 404);
     await expectStatus(call('getTestRun', run.id, null), 401);
     await assert.rejects(new NokanRepository(getDb(), stranger.id).testResults(board.id));
     const mcp = await new NokanRepository(getDb(), owner.id).testResults(board.id, run.id);
     assert.equal('invite_url' in mcp.runs[0], false);
});

test('the invitation makes an account that opens only its own runs', async () => {
     const { db, owner, board, run, token, tester, mails } = await invited();
     assert.match(mails[0], new RegExp(token));
     assert.equal(tester.role, 'TESTER');
     const mine = await call<TestRunSummary[]>('getMyTestRuns', null, tester);
     assert.deepEqual(mine.map((r) => [r.id, r.counts.total]), [[run.id, 2]]);
     // The link works once
     await expectStatus(call('describeTestInvite', token, null), 404);
     for (const name of ['getMyBoards', 'getAllUsers', 'getUserRole', 'getTestRun', 'getTestOverview', 'getCrmCompanies']) await expectStatus(call(name, name === 'getTestRun' ? run.id : board.id, tester), 403);
     assert.equal((await runAsUser(tester, () => realtime.GET(new Request('http://localhost/api/realtime') as never))).status, 403);
     assert.equal((await runAsUser(tester, () => upload.POST(new Request('http://localhost/api/upload', { method: 'POST', body: new FormData() }) as never))).status, 403);
     const people = await call<Array<{ id: string }>>('getAllUsers', null, owner);
     assert.equal(people.some((p) => p.id === tester.id), false);
     // Somebody else's run stays closed
     await createRun(db, owner, { board_id: board.id, email: 'owner@example.com', title: 'Mój', sections: [{ part: 'Web', section: 'Klienci' }], max_priority: 1 }, async () => ({}));
     const other = await db.test_runs.findFirstOrThrow({ where: { title: 'Mój' } });
     await expectStatus(call('getMyTestRun', other.id, tester), 404);
});

test('invitations: expired, closed, wrong person and an unproved account', async () => {
     const { db, owner, stranger, input } = await seed();
     const mailer = async () => ({});
     const { run } = await createRun(db, owner, { ...input, email: stranger.email }, mailer);
     // An open registration does not prove the address, so the link is still needed
     assert.ok(run.invite_url);
     assert.deepEqual(await call('getMyTestRuns', null, stranger), []);
     const token = run.invite_url.split('/').pop()!;
     assert.equal((await call<{ has_account: boolean }>('describeTestInvite', token, null)).has_account, true);
     await expectStatus(call('registerTester', { token, name: 'X', password: 'haslo-testera' }, null), 409);
     await expectStatus(call('acceptTestInvite', token, owner), 403);
     await call('updateTestRun', { id: run.id, closed: true }, owner);
     await expectStatus(call('acceptTestInvite', token, stranger), 404);
     await call('updateTestRun', { id: run.id, closed: false }, owner);
     await db.test_runs.update({ where: { id: run.id }, data: { invite_expires_at: new Date(Date.now() - 1000) } });
     await expectStatus(call('acceptTestInvite', token, stranger), 404);
     await db.test_runs.update({ where: { id: run.id }, data: { invite_expires_at: new Date(Date.now() + 60_000) } });
     await call('acceptTestInvite', token, stranger);
     assert.equal((await db.users.findUniqueOrThrow({ where: { id: stranger.id } })).role, 'TESTER');
     await expectStatus(call('describeTestInvite', 'zgadywanie', null), 404);
});

test('results: a description is required, screenshots keep their place, the owner is told at the end', async () => {
     const { db, owner, stranger, run, tester } = await invited();
     const { results } = await call<TestRunDetail>('getMyTestRun', run.id, tester);
     await expectStatus(call('saveTestResult', { result_id: results[0].id, status: 'failed', note: ' ' }, tester), 400);
     await expectStatus(call('saveTestResult', { result_id: results[0].id, status: 'passed' }, stranger), 404);

     const added = await runAsUser(tester, () => images.POST(picture(results[0].id, '0')));
     assert.equal(added.status, 200);
     const { url } = (await added.json()) as { url: string };
     await runAsUser(tester, () => images.POST(picture(results[0].id)));
     assert.equal((await runAsUser(tester, () => images.POST(picture(results[0].id, '0', 'image/svg+xml')))).status, 400);
     assert.equal((await runAsUser(stranger, () => images.POST(picture(results[0].id)))).status, 404);
     const open = (user: CurrentUser | null) => runAsUser(user, () => images.GET(new Request(`http://localhost${url}`)));
     assert.equal((await open(tester)).status, 200);
     assert.equal((await open(owner)).status, 200);
     assert.equal((await open(stranger)).status, 404);
     assert.equal((await open(null)).status, 401);

     assert.deepEqual(await call('saveTestResult', { result_id: results[0].id, status: 'failed', note: 'Nic się nie dzieje', device: 'iPhone 14' }, tester), { finished: false });
     assert.deepEqual(await call('saveTestResult', { result_id: results[1].id, status: 'passed' }, tester), { finished: true });
     const notes = await db.notifications.findMany({ where: { user_id: owner.id } });
     assert.equal(notes.length, 1);
     assert.match(notes[0].message ?? '', /do obejrzenia: 1/);

     const detail = await call<TestRunDetail<OwnerTestRun>>('getTestRun', run.id, owner);
     assert.deepEqual(detail.run.counts, { total: 2, passed: 1, failed: 1, blocked: 0, todo: 0 });
     assert.deepEqual(detail.results[0].images.map((i) => i.slot), [0, null]);

     const { task_id } = await call<{ task_id: string }>('createTaskFromTestResult', results[0].id, owner);
     assert.deepEqual(await call('createTaskFromTestResult', results[0].id, owner), { task_id });
     const task = await db.tasks.findUniqueOrThrow({ where: { id: task_id }, include: { task_attachments: true } });
     assert.match(task.description ?? '', /Nic się nie dzieje[\s\S]*2\. W pole Nazwa wpisz Jan Testowy\.\n3\. Kliknij Zapisz/);
     assert.equal(task.task_attachments.length, 2);
     await expectStatus(call('createTaskFromTestResult', results[1].id, owner), 400);

     // Access taken back
     await call('updateTestRun', { id: run.id, closed: true }, owner);
     await expectStatus(call('getMyTestRun', run.id, tester), 404);
     await expectStatus(call('saveTestResult', { result_id: results[0].id, status: 'passed' }, tester), 404);
     assert.equal((await open(tester)).status, 404);
     await call('deleteTestRun', run.id, owner);
     assert.equal((await open(owner)).status, 404);
});
