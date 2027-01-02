/**
 * Manual tests: scenarios and runs of a board (owner) and the screens of an invited tester.
 *
 * @module server/rpc/procedures/testing
 */

import type { OwnerTestRun, TestOverview, TestRunDetail, TestRunSummary, TestStatus } from '@/app/types/testingTypes';
import { checkRateLimit } from '@/app/lib/public-api/rate-limiter';
import { assertBoardAccess } from '@/server/auth/access';
import { getStorage } from '@/server/storage/storage';
import { importScenarios } from '@/server/testing/scenarios';
import * as runs from '@/server/testing/runs';
import { RpcError } from '../errors';
import { procedure } from '../procedure';

/** Calls open to accounts with the role TESTER. */
const TESTER = { tester: true };
/** Invitation calls work before signing in; the token is the proof. */
const INVITE = { public: true, tester: true };

/** Slows down guessing of invitation calls. */
function limitInvite(token: unknown): void {
     if (!checkRateLimit(`test-invite:${String(token).slice(0, 64)}`, 20).allowed) throw new RpcError(429, 'Za dużo prób. Spróbuj za minutę.');
}

export const testingProcedures = {
     getTestOverview: procedure<string, TestOverview>(async ({ db, user }, boardId) => runs.getOverview(db, user, boardId)),

     /** Reads scenarios from a documentation page and its subpages. */
     importTestScenarios: procedure<{ board_id: string; page_id: string }, { count: number }>(async ({ db, user }, input) => {
          await assertBoardAccess(db, user, input.board_id);
          return importScenarios(db, input.board_id, input.page_id);
     }),

     getTestRun: procedure<string, TestRunDetail<OwnerTestRun>>(async ({ db, user }, id) => runs.getOwnerRun(db, user, id)),
     createTestRun: procedure<runs.NewRunInput, { run: OwnerTestRun; email_sent: boolean }>(async ({ db, user }, input) => runs.createRun(db, user, input)),
     updateTestRun: procedure<{ id: string; closed?: boolean; instructions?: string | null; resend?: boolean }, { email_sent: boolean }>(async ({ db, user }, input) => runs.updateRun(db, user, input)),
     deleteTestRun: procedure<string, null>(async ({ db, user }, id) => runs.deleteRun(db, user, getStorage(), id)),
     createTaskFromTestResult: procedure<string, { task_id: string }>(async ({ db, user }, id) => runs.createTaskFromResult(db, user, getStorage(), id)),

     describeTestInvite: procedure<string, { title: string; inviter: string; email: string; has_account: boolean }>(async ({ db }, token) => {
          limitInvite(token);
          return runs.describeInvite(db, token);
     }, INVITE),
     registerTester: procedure<{ token: string; name: string; password: string }, { email: string }>(async ({ db }, input) => {
          limitInvite(input?.token);
          return runs.registerTester(db, input);
     }, INVITE),
     acceptTestInvite: procedure<string, { run_id: string }>(async ({ db, user }, token) => runs.acceptInvite(db, user, token), TESTER),

     getMyTestRuns: procedure<void, TestRunSummary[]>(async ({ db, user }) => runs.listMyRuns(db, user), TESTER),
     getMyTestRun: procedure<string, TestRunDetail>(async ({ db, user }, id) => runs.getMyRun(db, user, id), TESTER),
     saveTestResult: procedure<{ result_id: string; status: TestStatus; note?: string | null; device?: string | null }, { finished: boolean }>(async ({ db, user }, input) => runs.saveResult(db, user, input), TESTER),
     removeTestImage: procedure<{ result_id: string; url: string }, null>(async ({ db, user }, input) => runs.removeImage(db, user, getStorage(), input), TESTER),
};
