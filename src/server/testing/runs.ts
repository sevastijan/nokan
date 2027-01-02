/**
 * Test runs: a set of scenarios given to one invited person, their results and
 * what the owner does with them. Testers reach only their own open runs.
 *
 * @module server/testing/runs
 */

import { randomBytes, randomUUID } from 'node:crypto';
import path from 'node:path';
import type { Db } from '@/server/db/client';
import type { Prisma } from '@/generated/prisma/client';
import type { CurrentUser } from '@/server/auth/current-user';
import type { OwnerTestRun, TestCounts, TestImage, TestOverview, TestResultView, TestRunDetail, TestRunSummary, TestSection, TestStatus } from '@/app/types/testingTypes';
import { readSteps } from '@/lib/test-steps';
import { assertBoardAccess } from '@/server/auth/access';
import { badRequest, conflict, forbidden, notFound } from '@/server/rpc/errors';
import { registerAccount } from '@/server/services/accounts';
import { invitationBaseUrl, resendMailer, type InvitationMailer } from '@/server/services/invitations';
import { sendPushSafely } from '@/server/services/push';
import type { FileStorage } from '@/server/storage/storage';
import { htmlToPlainText, testInvitationTemplate } from '@/app/lib/email/templates';

const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const STATUSES: readonly TestStatus[] = ['todo', 'passed', 'failed', 'blocked'];
/** Days an unused invitation link works. */
const INVITE_DAYS = 14;
const MAX_NOTE = 4000;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
/** Most screenshots of one scenario. */
export const MAX_IMAGES = 12;
/** Accepted screenshot types; SVG is out because it can carry scripts. */
const IMAGE_TYPES: Record<string, string> = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif' };

const RUN_INCLUDE = { tester: { select: { name: true, custom_name: true } }, results: { select: { status: true } } } satisfies Prisma.test_runsInclude;
type RunRow = Prisma.test_runsGetPayload<{ include: typeof RUN_INCLUDE }>;

const RESULT_INCLUDE = { test_case: true, task: { select: { id: true, title: true, completed: true } } } satisfies Prisma.test_resultsInclude;
type ResultRow = Prisma.test_resultsGetPayload<{ include: typeof RESULT_INCLUDE }>;

/**
 * @param results - Results of a run
 * @returns Numbers by status
 */
function countResults(results: Array<{ status: string }>): TestCounts {
     const of = (status: TestStatus) => results.filter((r) => r.status === status).length;
     return { total: results.length, passed: of('passed'), failed: of('failed'), blocked: of('blocked'), todo: of('todo') };
}

/** @returns Run as the tester sees it on a list */
function toSummary(run: RunRow): TestRunSummary {
     return { id: run.id, title: run.title, counts: countResults(run.results), created_at: run.created_at.toISOString(), finished_at: run.finished_at?.toISOString() ?? null, closed_at: run.closed_at?.toISOString() ?? null };
}

/** @returns Run as the owner sees it on a list */
function toOwnerRun(run: RunRow): OwnerTestRun {
     return {
          ...toSummary(run),
          tester_email: run.tester_email,
          tester_name: run.tester?.custom_name || run.tester?.name || null,
          invite_url: run.invite_token ? inviteUrl(run.invite_token) : null,
          invite_expired: !!run.invite_expires_at && run.invite_expires_at < new Date(),
     };
}

/**
 * @param row - Result with its scenario
 * @param owner - Adds the card made from the failure
 * @returns Result for the browser
 */
function toResultView(row: ResultRow, owner: boolean): TestResultView {
     const { test_case: c } = row;
     return {
          id: row.id,
          code: c.code,
          part: c.part,
          section: c.section,
          title: c.title,
          role: c.role,
          priority: c.priority,
          before: c.before,
          steps: c.steps,
          expected: c.expected,
          status: row.status as TestStatus,
          note: row.note,
          device: row.device,
          images: row.images.map(toImage),
          tested_at: row.tested_at?.toISOString() ?? null,
          ...(owner ? { task: row.task && { id: row.task.id, title: row.task.title ?? '', completed: row.task.completed } } : {}),
     };
}

/** @returns Access-checked address of a screenshot */
function imageUrl(file: string): string {
     return `/api/testing/images?path=${encodeURIComponent(file)}`;
}

/** @returns Screenshot with its place; stored as "<run>/<result>/<slot or x>-<uuid>.<ext>" */
function toImage(file: string): TestImage {
     const slot = /^(\d+)-/.exec(path.basename(file))?.[1];
     return { url: imageUrl(file), slot: slot === undefined ? null : Number(slot) };
}

/** @returns Link that opens an invitation */
function inviteUrl(token: string): string {
     return `${invitationBaseUrl()}/testy/zaproszenie/${token}`;
}

/** @returns Results of a run in the order of the documents */
function loadResults(db: Db, runId: string): Promise<ResultRow[]> {
     return db.test_results.findMany({ where: { run_id: runId }, include: RESULT_INCLUDE, orderBy: { test_case: { sort_order: 'asc' } } });
}

// ---------------------------------------------------------------------------
// Owner
// ---------------------------------------------------------------------------

/**
 * Scenarios by section and runs of a board.
 *
 * @param db - Prisma client
 * @param user - Caller (needs board access)
 * @param boardId - Board
 * @returns Overview for the test screen
 */
export async function getOverview(db: Db, user: CurrentUser, boardId: string): Promise<TestOverview> {
     await assertBoardAccess(db, user, boardId);
     const [cases, runs] = await Promise.all([
          db.test_cases.findMany({ where: { board_id: boardId, active: true }, orderBy: { sort_order: 'asc' }, select: { part: true, section: true, internal: true, priority: true, updated_at: true } }),
          boardRuns(db, boardId),
     ]);
     const sections = new Map<string, TestSection>();
     for (const c of cases) {
          const key = `${c.part}|${c.section}`;
          const entry = sections.get(key) ?? { part: c.part, section: c.section, internal: c.internal, counts: [0, 0, 0] };
          entry.counts[c.priority - 1] += 1;
          sections.set(key, entry);
     }
     return { sections: [...sections.values()], runs, updated_at: cases[0]?.updated_at.toISOString() ?? null };
}

/**
 * @param db - Prisma client
 * @param boardId - Board (access already checked)
 * @returns Its runs, newest first
 */
export async function boardRuns(db: Db, boardId: string): Promise<OwnerTestRun[]> {
     return (await db.test_runs.findMany({ where: { board_id: boardId }, orderBy: { created_at: 'desc' }, include: RUN_INCLUDE })).map(toOwnerRun);
}

/**
 * @param db - Prisma client
 * @param runId - Run (access already checked)
 * @returns What did not work, in the order of the documents
 */
export async function runFailures(db: Db, runId: string) {
     return (await loadResults(db, runId))
          .filter((r) => r.status === 'failed' || r.status === 'blocked')
          .map((r) => ({ code: r.test_case.code, title: r.test_case.title, status: r.status as TestStatus, note: r.note, device: r.device, images: r.images.length, task_id: r.task_id }));
}

/** Loads a run of a board the caller can open. */
async function requireOwnedRun(db: Db, user: CurrentUser, runId: string): Promise<RunRow> {
     const run = await db.test_runs.findUnique({ where: { id: runId }, include: RUN_INCLUDE });
     if (!run) throw notFound('Nie ma takiego testu.');
     await assertBoardAccess(db, user, run.board_id);
     return run;
}

/**
 * @param db - Prisma client
 * @param user - Caller (needs access to the run's board)
 * @param runId - Run
 * @returns The run with every scenario and result
 */
export async function getOwnerRun(db: Db, user: CurrentUser, runId: string): Promise<TestRunDetail<OwnerTestRun>> {
     const run = await requireOwnedRun(db, user, runId);
     return { run: toOwnerRun(run), instructions: run.instructions, results: (await loadResults(db, run.id)).map((r) => toResultView(r, true)) };
}

/** What a new run covers and who gets it. */
export interface NewRunInput {
     board_id: string;
     email: string;
     title: string;
     instructions?: string | null;
     sections: Array<{ part: string; section: string }>;
     /** 1 = only the most important, 3 = everything. */
     max_priority: number;
}

/** E-mails the tester: an invitation link, or the list of runs for somebody who already has an account. */
async function mailTester(db: Db, user: CurrentUser, run: { title: string; tester_email: string; invite_token: string | null }, mailer: InvitationMailer): Promise<boolean> {
     const inviter = await db.users.findUnique({ where: { id: user.id }, select: { name: true, custom_name: true } });
     const name = inviter?.custom_name || inviter?.name || 'Zespół Nokan';
     const html = testInvitationTemplate(run.title, name, run.invite_token ? inviteUrl(run.invite_token) : `${invitationBaseUrl()}/testy`);
     const sent = await mailer({ to: run.tester_email, replyTo: user.email, subject: `${name} prosi o sprawdzenie: ${run.title}`, html, text: htmlToPlainText(html) }).catch((err: unknown) => ({ error: err instanceof Error ? err.message : 'send failed' }));
     if (sent.error) console.error('[testing] e-mail error:', sent.error);
     return !sent.error;
}

/** @returns Fresh invitation fields */
function newInvite() {
     return { invite_token: randomBytes(32).toString('base64url'), invite_expires_at: new Date(Date.now() + INVITE_DAYS * 86_400_000) };
}

/**
 * Finds an account that may get a run without the invitation link. Registration does not check
 * addresses, so a stranger's account counts only after it has proved the address once (tester)
 * or works on a board already.
 */
async function findKnownAccount(db: Db, user: CurrentUser, email: string): Promise<{ id: string } | null> {
     const account = await db.users.findFirst({ where: { email: { equals: email, mode: 'insensitive' } }, select: { id: true, role: true, _count: { select: { team_members: true } } } });
     if (!account) return null;
     return account.id === user.id || account._count.team_members > 0 || ['OWNER', 'PROJECT_MANAGER', 'TESTER'].includes(account.role ?? '') ? { id: account.id } : null;
}

/**
 * Creates a run and invites the tester. Somebody who already works in Nokan gets access at once.
 *
 * @param db - Prisma client
 * @param user - Caller (needs board access)
 * @param input - Scope and person
 * @param mailer - E-mail sender
 * @returns The run and whether the e-mail went out
 */
export async function createRun(db: Db, user: CurrentUser, input: NewRunInput, mailer: InvitationMailer = resendMailer): Promise<{ run: OwnerTestRun; email_sent: boolean }> {
     await assertBoardAccess(db, user, input.board_id);
     const email = String(input.email ?? '').trim().toLowerCase();
     if (!EMAIL.test(email)) throw badRequest('Podaj poprawny adres e-mail.');
     const title = String(input.title ?? '').trim().slice(0, 200);
     if (!title) throw badRequest('Podaj nazwę testu.');
     if (!Array.isArray(input.sections) || input.sections.length === 0) throw badRequest('Wybierz, co ma być sprawdzone.');
     const cases = await db.test_cases.findMany({
          where: { board_id: input.board_id, active: true, priority: { lte: Number(input.max_priority) || 3 }, OR: input.sections.map(({ part, section }) => ({ part: String(part), section: String(section) })) },
          select: { id: true },
     });
     if (cases.length === 0) throw badRequest('Wybrane części nie mają scenariuszy o tej ważności.');

     const account = await findKnownAccount(db, user, email);
     const run = await db.test_runs.create({
          data: {
               board_id: input.board_id,
               title,
               instructions: String(input.instructions ?? '').trim().slice(0, MAX_NOTE) || null,
               tester_email: email,
               invited_by: user.id,
               ...(account ? { tester_id: account.id } : newInvite()),
               results: { createMany: { data: cases.map((c) => ({ case_id: c.id })) } },
          },
          include: RUN_INCLUDE,
     });
     const own = account?.id === user.id;
     return { run: toOwnerRun(run), email_sent: own ? true : await mailTester(db, user, run, mailer) };
}

/**
 * Takes access back or gives it again, changes the notes for the tester, or sends the invitation once more.
 *
 * @param db - Prisma client
 * @param user - Caller (needs access to the run's board)
 * @param input - Run and changes
 * @param mailer - E-mail sender
 * @returns Whether the e-mail went out (true when none was asked for)
 */
export async function updateRun(db: Db, user: CurrentUser, input: { id: string; closed?: boolean; instructions?: string | null; resend?: boolean }, mailer: InvitationMailer = resendMailer): Promise<{ email_sent: boolean }> {
     const run = await requireOwnedRun(db, user, input.id);
     const updated = await db.test_runs.update({
          where: { id: run.id },
          data: {
               ...(input.closed !== undefined ? { closed_at: input.closed ? new Date() : null } : {}),
               ...(input.instructions !== undefined ? { instructions: String(input.instructions ?? '').trim().slice(0, MAX_NOTE) || null } : {}),
               ...(input.resend && !run.tester_id ? newInvite() : {}),
          },
     });
     return { email_sent: input.resend ? await mailTester(db, user, updated, mailer) : true };
}

/**
 * Deletes a run with its results and screenshots.
 *
 * @param db - Prisma client
 * @param user - Caller (needs access to the run's board)
 * @param storage - File storage
 * @param runId - Run
 */
export async function deleteRun(db: Db, user: CurrentUser, storage: FileStorage, runId: string): Promise<null> {
     await requireOwnedRun(db, user, runId);
     const images = (await db.test_results.findMany({ where: { run_id: runId }, select: { images: true } })).flatMap((r) => r.images);
     await db.test_runs.delete({ where: { id: runId } });
     if (images.length) await storage.remove('test-images', images);
     return null;
}

/** @returns Text without the markers of screen names and values */
function plain(text: string): string {
     return text.replace(/\*\*|`/g, '');
}

/**
 * Makes a bug card from a failed scenario: steps, expected result, the tester's words and screenshots.
 * A second call returns the same card.
 *
 * @param db - Prisma client
 * @param user - Caller (needs access to the run's board)
 * @param storage - File storage
 * @param resultId - Failed result
 * @returns Card id
 */
export async function createTaskFromResult(db: Db, user: CurrentUser, storage: FileStorage, resultId: string): Promise<{ task_id: string }> {
     const row = await db.test_results.findUnique({ where: { id: resultId }, include: { test_case: true, run: { select: { board_id: true, title: true } } } });
     if (!row) throw notFound('Nie ma takiego wyniku.');
     await assertBoardAccess(db, user, row.run.board_id);
     if (row.task_id) return { task_id: row.task_id };
     if (row.status !== 'failed' && row.status !== 'blocked') throw badRequest('Kartę można założyć tylko z błędu.');
     const column = await db.columns.findFirst({ where: { board_id: row.run.board_id }, orderBy: { order: 'asc' }, select: { id: true } });
     if (!column) throw badRequest('Ta tablica nie ma kolumn.');
     const c = row.test_case;
     const description = [
          `**Co się stało:** ${row.note ?? 'bez opisu'}`,
          `**Ma być:** ${plain(c.expected)}`,
          `**Kroki**\n${readSteps(c.steps).flatMap((s) => (s.kind === 'do' ? [`${s.no}. ${plain(s.text)}`] : [])).join('\n')}`,
          `**Skąd:** test „${row.run.title}”, scenariusz ${c.code}${c.role ? `, konto: ${c.role}` : ''}${row.device ? `, urządzenie: ${row.device}` : ''}.`,
     ].join('\n\n');
     const task = await db.tasks.create({
          data: { board_id: row.run.board_id, column_id: column.id, title: `${c.title}: nie działa (${c.code}, ${c.part})`.slice(0, 250), description, type: 'bug', created_by: user.id },
          select: { id: true },
     });
     await db.test_results.update({ where: { id: row.id }, data: { task_id: task.id } });
     for (const [i, file] of row.images.entries()) {
          const image = await storage.read('test-images', file);
          if (!image) continue;
          const target = `task-attachments/${task.id}/${randomUUID()}${path.extname(file)}`;
          await storage.write('attachments', target, image.data);
          await db.task_attachments.create({ data: { task_id: task.id, file_name: `${c.code}-${i + 1}${path.extname(file)}`, file_path: target, file_size: image.data.length, mime_type: image.contentType, uploaded_by: user.id } });
     }
     return { task_id: task.id };
}

// ---------------------------------------------------------------------------
// Invitation
// ---------------------------------------------------------------------------

/** Loads the run of a working invitation. */
async function requireInvite(db: Db, token: unknown) {
     const run = typeof token === 'string' && TOKEN.test(token) ? await db.test_runs.findUnique({ where: { invite_token: token }, include: { inviter: { select: { name: true, custom_name: true } } } }) : null;
     if (!run || run.closed_at || (run.invite_expires_at && run.invite_expires_at < new Date())) throw notFound('To zaproszenie już nie działa. Poproś o nowe.');
     return run;
}

/**
 * Describes an invitation to somebody holding its link.
 *
 * @param db - Prisma client
 * @param token - Invitation token
 * @returns Who invites, to what, and whether the address already has an account
 */
export async function describeInvite(db: Db, token: string): Promise<{ title: string; inviter: string; email: string; has_account: boolean }> {
     const run = await requireInvite(db, token);
     const account = await db.users.findFirst({ where: { email: { equals: run.tester_email, mode: 'insensitive' } }, select: { id: true } });
     return { title: run.title, inviter: run.inviter?.custom_name || run.inviter?.name || 'Zespół Nokan', email: run.tester_email, has_account: !!account };
}

/**
 * Creates the tester's account for the invited address. The role TESTER opens nothing but their runs;
 * the run itself comes with {@link acceptInvite} after signing in.
 *
 * @param db - Prisma client
 * @param input - Invitation token, name and password
 * @returns E-mail to sign in with
 */
export async function registerTester(db: Db, input: { token: string; name: string; password: string }): Promise<{ email: string }> {
     const run = await requireInvite(db, input.token);
     if (!String(input.name ?? '').trim()) throw badRequest('Podaj imię.');
     if (typeof input.password !== 'string' || input.password.length < 8) throw badRequest('Hasło musi mieć co najmniej 8 znaków.');
     const account = await db.users.findFirst({ where: { email: { equals: run.tester_email, mode: 'insensitive' } }, select: { id: true } });
     if (account) throw conflict('Ten adres ma już konto. Zaloguj się.');
     const { id } = await registerAccount(db, { name: input.name, email: run.tester_email, password: input.password, confirmPassword: input.password });
     await db.users.update({ where: { id }, data: { role: 'TESTER' } });
     return { email: run.tester_email };
}

/** Gives the account every run waiting for its address. */
async function bindRuns(db: Db, userId: string, email: string): Promise<void> {
     await db.test_runs.updateMany({ where: { tester_email: email, tester_id: null }, data: { tester_id: userId, invite_token: null, invite_expires_at: null } });
}

/**
 * Accepts an invitation as the signed-in person. An account with no project of its own becomes a tester account.
 *
 * @param db - Prisma client
 * @param user - Caller; the address must be the invited one
 * @param token - Invitation token
 * @returns The run
 */
export async function acceptInvite(db: Db, user: CurrentUser, token: string): Promise<{ run_id: string }> {
     const run = await requireInvite(db, token);
     if (user.email.toLowerCase() !== run.tester_email) throw forbidden(`Zaproszenie jest dla adresu ${run.tester_email}. Zaloguj się na to konto.`);
     if (user.role === 'MEMBER' || user.role === null) {
          const [boards, teams] = await Promise.all([db.boards.count({ where: { user_id: user.id } }), db.team_members.count({ where: { user_id: user.id } })]);
          if (boards + teams === 0) await db.users.update({ where: { id: user.id }, data: { role: 'TESTER' } });
     }
     await bindRuns(db, user.id, run.tester_email);
     return { run_id: run.id };
}

// ---------------------------------------------------------------------------
// Tester
// ---------------------------------------------------------------------------

/**
 * @param db - Prisma client
 * @param user - Tester
 * @returns Their open runs, newest first
 */
export async function listMyRuns(db: Db, user: CurrentUser): Promise<TestRunSummary[]> {
     const runs = await db.test_runs.findMany({ where: { tester_id: user.id, closed_at: null }, orderBy: { created_at: 'desc' }, include: RUN_INCLUDE });
     return runs.map(toSummary);
}

/**
 * @param db - Prisma client
 * @param user - Tester
 * @param runId - Run
 * @returns The run with its scenarios, in order
 */
export async function getMyRun(db: Db, user: CurrentUser, runId: string): Promise<TestRunDetail> {
     const run = await db.test_runs.findFirst({ where: { id: String(runId), tester_id: user.id, closed_at: null }, include: RUN_INCLUDE });
     if (!run) throw notFound('Ten test jest niedostępny.');
     return { run: toSummary(run), instructions: run.instructions, results: (await loadResults(db, run.id)).map((r) => toResultView(r, false)) };
}

/** Loads a result the tester may change. */
async function requireMyResult(db: Db, user: CurrentUser, resultId: string) {
     const row = await db.test_results.findFirst({ where: { id: String(resultId), run: { tester_id: user.id, closed_at: null } }, include: { run: true } });
     if (!row) throw notFound('Ten test jest niedostępny.');
     return row;
}

/**
 * Saves what the tester saw. The last answer of a run tells the person who ordered it.
 *
 * @param db - Prisma client
 * @param user - Tester
 * @param input - Result, status, description and device
 * @returns Whether the run is complete
 */
export async function saveResult(db: Db, user: CurrentUser, input: { result_id: string; status: TestStatus; note?: string | null; device?: string | null }): Promise<{ finished: boolean }> {
     if (!STATUSES.includes(input.status)) throw badRequest('Nieznany wynik.');
     const row = await requireMyResult(db, user, input.result_id);
     const note = String(input.note ?? '').trim().slice(0, MAX_NOTE) || null;
     if ((input.status === 'failed' || input.status === 'blocked') && !note) throw badRequest('Napisz, co się stało.');
     await db.test_results.update({
          where: { id: row.id },
          data: { status: input.status, note, device: String(input.device ?? '').trim().slice(0, 120) || null, tested_at: input.status === 'todo' ? null : new Date() },
     });
     const left = await db.test_results.count({ where: { run_id: row.run_id, status: 'todo' } });
     if (left > 0) {
          if (row.run.finished_at) await db.test_runs.update({ where: { id: row.run_id }, data: { finished_at: null } });
          return { finished: false };
     }
     const { count } = await db.test_runs.updateMany({ where: { id: row.run_id, finished_at: null }, data: { finished_at: new Date() } });
     if (count > 0) await notifyFinished(db, user, row.run);
     return { finished: true };
}

/** Tells the person who ordered the run that it is complete; a failure here never blocks the tester. */
async function notifyFinished(db: Db, tester: CurrentUser, run: { id: string; board_id: string; title: string; invited_by: string | null }): Promise<void> {
     if (!run.invited_by || run.invited_by === tester.id) return;
     try {
          const failed = await db.test_results.count({ where: { run_id: run.id, status: { in: ['failed', 'blocked'] } } });
          const body = `${tester.name || tester.email}: test „${run.title}” skończony, do obejrzenia: ${failed}.`;
          const link = `/board/${run.board_id}/testy?run=${run.id}`;
          await db.notifications.create({ data: { user_id: run.invited_by, type: 'test_finished', board_id: run.board_id, message: body, link, read: false } });
          await sendPushSafely(db, { userId: run.invited_by, title: 'Test skończony', body, url: link, tag: `test-${run.id}`, type: 'notification' });
     } catch (err) {
          console.error('[testing] notification failed', err);
     }
}

/**
 * Adds a screenshot to a result.
 *
 * @param db - Prisma client
 * @param user - Tester
 * @param storage - File storage
 * @param input - Result, place in the steps and picture
 * @returns The stored picture
 */
export async function addImage(db: Db, user: CurrentUser, storage: FileStorage, input: { resultId: string; slot?: string | null; file: File | null }): Promise<TestImage> {
     const row = await requireMyResult(db, user, input.resultId);
     const { file } = input;
     if (!file || file.size === 0) throw badRequest('Wybierz zdjęcie.');
     if (file.size > MAX_IMAGE_BYTES) throw badRequest('Zdjęcie jest za duże (najwyżej 10 MB).');
     const ext = IMAGE_TYPES[file.type];
     if (!ext) throw badRequest('Dodaj zdjęcie JPG, PNG, WebP albo GIF.');
     if (row.images.length >= MAX_IMAGES) throw badRequest(`Najwyżej ${MAX_IMAGES} zdjęć do jednego scenariusza.`);
     const filePath = `${row.run_id}/${row.id}/${/^\d{1,2}$/.test(input.slot ?? '') ? input.slot : 'x'}-${randomUUID()}${ext}`;
     await storage.write('test-images', filePath, Buffer.from(await file.arrayBuffer()));
     await db.test_results.update({ where: { id: row.id }, data: { images: { push: filePath } } });
     return toImage(filePath);
}

/**
 * Removes a screenshot from a result.
 *
 * @param db - Prisma client
 * @param user - Tester
 * @param storage - File storage
 * @param input - Result and address of the picture
 */
export async function removeImage(db: Db, user: CurrentUser, storage: FileStorage, input: { result_id: string; url: string }): Promise<null> {
     const row = await requireMyResult(db, user, input.result_id);
     const file = row.images.find((f) => imageUrl(f) === input.url);
     if (!file) return null;
     await db.test_results.update({ where: { id: row.id }, data: { images: row.images.filter((f) => f !== file) } });
     await storage.remove('test-images', [file]);
     return null;
}

/**
 * Reads a screenshot for the tester of the run or a member of its board.
 *
 * @param db - Prisma client
 * @param user - Caller
 * @param storage - File storage
 * @param filePath - Stored path
 * @returns The file
 */
export async function readImage(db: Db, user: CurrentUser, storage: FileStorage, filePath: string) {
     const row = filePath ? await db.test_results.findFirst({ where: { images: { has: filePath } }, select: { run: { select: { tester_id: true, closed_at: true, board_id: true } } } }) : null;
     if (!row) throw notFound('Nie ma takiego zdjęcia.');
     if (row.run.tester_id !== user.id || row.run.closed_at) await assertBoardAccess(db, user, row.run.board_id);
     const file = await storage.read('test-images', filePath);
     if (!file) throw notFound('Nie ma takiego zdjęcia.');
     return { ...file, fileName: path.basename(filePath) };
}
