/**
 * Test harness for everything that touches the database.
 *
 * Each test file calls `useTestDatabase()`. The first file of a run recreates
 * the database `nokan_test` (or TEST_DATABASE_URL) from the Prisma migrations;
 * every test starts with empty tables. Procedures are called through the same
 * dispatcher the HTTP route uses, as a given user.
 *
 * Needs a local PostgreSQL. Run: npm run test:db
 *
 * @module tests/db/harness
 */

import { before, beforeEach, after } from 'node:test';
import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { TEST_URL } from './env';
import { getDb, closeDb } from '../../src/server/db/client';
import { dispatch } from '../../src/server/rpc/dispatch';
import type { CurrentUser } from '../../src/server/auth/current-user';

export { getDb };

let prepared = false;

/**
 * Drops and recreates the test database and applies all migrations. Exported
 * for suites that seed once and keep the data for all their tests.
 */
export async function prepareDatabase(): Promise<void> {
     if (prepared) return;
     const url = new URL(TEST_URL);
     const dbName = url.pathname.slice(1);
     url.pathname = '/postgres';
     const admin = new pg.Client({ connectionString: url.toString() });
     await admin.connect();
     await admin.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
     await admin.query(`CREATE DATABASE "${dbName}"`);
     await admin.end();
     execSync('npx prisma migrate deploy', { env: { ...process.env, DATABASE_URL: TEST_URL }, stdio: 'pipe' });
     prepared = true;
}

/**
 * Empties every application table.
 */
export async function truncateAll(): Promise<void> {
     const db = getDb();
     const rows = await db.$queryRaw<Array<{ tablename: string }>>`
          SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
     if (rows.length === 0) return;
     await db.$executeRawUnsafe(`TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
}

/**
 * Registers the hooks: database once per file, empty tables before each test.
 */
export function useTestDatabase(): void {
     before(prepareDatabase);
     beforeEach(truncateAll);
     after(closeDb);
}

/**
 * Error of a procedure call, with the HTTP status the route would answer.
 */
export class CallError extends Error {
     constructor(
          readonly status: number,
          message: string,
     ) {
          super(message);
     }
}

/**
 * Calls a procedure as `user`, like POST /api/rpc/<name> would.
 *
 * @param name - Procedure name.
 * @param args - Arguments.
 * @param user - Caller (null = not signed in).
 * @returns The procedure's data.
 * @throws CallError with the status when the call fails.
 */
export async function call<T = unknown>(name: string, args: unknown, user: CurrentUser | null): Promise<T> {
     // Round-trip through JSON like the HTTP route, so tests see exactly what the browser gets
     const outcome = await dispatch(name, JSON.parse(JSON.stringify(args ?? null)), user);
     if (!outcome.ok) throw new CallError(outcome.status, outcome.error);
     return JSON.parse(JSON.stringify(outcome.data)) as T;
}

/**
 * Asserts that a call fails with `status`.
 *
 * @param promise - The call.
 * @param status - Expected HTTP status.
 */
export async function expectStatus(promise: Promise<unknown>, status: number): Promise<void> {
     try {
          await promise;
     } catch (err) {
          if (err instanceof CallError && err.status === status) return;
          throw new Error(`Expected status ${status}, got ${err instanceof CallError ? `${err.status} ${err.message}` : String(err)}`);
     }
     throw new Error(`Expected status ${status}, but the call succeeded`);
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

/**
 * Creates a user.
 *
 * @param overrides - Column values.
 * @returns The user as the dispatcher's CurrentUser plus the row.
 */
export async function createUser(overrides: Partial<{ email: string; name: string; role: 'OWNER' | 'PROJECT_MANAGER' | 'MEMBER'; image: string; custom_name: string }> = {}): Promise<CurrentUser & { image: string | null }> {
     const email = overrides.email ?? `user-${randomUUID().slice(0, 8)}@example.com`;
     const row = await getDb().users.create({
          data: { email, name: overrides.name ?? email.split('@')[0], role: overrides.role ?? 'MEMBER', image: overrides.image ?? null, custom_name: overrides.custom_name ?? null },
     });
     return { id: row.id, email: row.email, name: row.name, role: row.role as CurrentUser['role'], image: row.image };
}

/**
 * Creates a board owned by `owner`, with a team holding the owner and `members`
 * (like addBoard does) and the given columns.
 *
 * @param owner - Board owner.
 * @param opts - Title, members and column titles.
 * @returns Board id, team id and column ids in order.
 */
export async function createBoard(
     owner: { id: string },
     opts: { title?: string; members?: Array<{ id: string }>; columns?: string[] } = {},
): Promise<{ id: string; teamId: string; columnIds: string[] }> {
     const db = getDb();
     const board = await db.boards.create({ data: { title: opts.title ?? 'Board', user_id: owner.id } });
     const team = await db.teams.create({ data: { name: opts.title ?? 'Board', board_id: board.id } });
     const memberIds = [owner.id, ...(opts.members ?? []).map((m) => m.id)];
     await db.team_members.createMany({ data: [...new Set(memberIds)].map((user_id) => ({ team_id: team.id, user_id })) });
     const columnIds: string[] = [];
     for (const [order, title] of (opts.columns ?? ['To Do', 'Done']).entries()) {
          const col = await db.columns.create({ data: { board_id: board.id, title, order } });
          columnIds.push(col.id);
     }
     return { id: board.id, teamId: team.id, columnIds };
}

/**
 * Creates a task.
 *
 * @param boardId - Board.
 * @param columnId - Column.
 * @param data - Other column values.
 * @returns The task id.
 */
export async function createTask(boardId: string, columnId: string, data: Record<string, unknown> = {}): Promise<string> {
     const row = await getDb().tasks.create({ data: { board_id: boardId, column_id: columnId, title: 'Task', ...data } as never });
     return row.id;
}
