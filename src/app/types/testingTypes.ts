/** What the tester said about a scenario. */
export type TestStatus = 'todo' | 'passed' | 'failed' | 'blocked';

/** Screenshot of a result; opens only for the tester and board members. */
export interface TestImage {
     url: string;
     /** Place in the steps it was asked for, from 0; null = added by the tester on their own. */
     slot: number | null;
}

/** Scenario with its result, as shown to the tester and the owner. */
export interface TestResultView {
     id: string;
     code: string;
     part: string;
     section: string;
     title: string;
     role: string | null;
     priority: number;
     before: string | null;
     steps: string[];
     expected: string;
     status: TestStatus;
     note: string | null;
     device: string | null;
     images: TestImage[];
     tested_at: string | null;
     /** Card made from the failure; only for the owner. */
     task?: { id: string; title: string; completed: boolean } | null;
}

/** Numbers of a run. */
export interface TestCounts {
     total: number;
     passed: number;
     failed: number;
     blocked: number;
     todo: number;
}

/** A run on a list. */
export interface TestRunSummary {
     id: string;
     title: string;
     counts: TestCounts;
     created_at: string;
     finished_at: string | null;
     closed_at: string | null;
}

/** A run on the owner's list. */
export interface OwnerTestRun extends TestRunSummary {
     tester_email: string;
     tester_name: string | null;
     /** Invitation link while nobody has accepted it. */
     invite_url: string | null;
     invite_expired: boolean;
}

/** A run with its scenarios. */
export interface TestRunDetail<R extends TestRunSummary = TestRunSummary> {
     run: R;
     instructions: string | null;
     results: TestResultView[];
}

/** Section of scenarios to pick for a run. */
export interface TestSection {
     part: string;
     section: string;
     internal: boolean;
     /** Number of scenarios by priority: [P1, P2, P3]. */
     counts: [number, number, number];
}

/** Everything the board's test screen lists. */
export interface TestOverview {
     sections: TestSection[];
     runs: OwnerTestRun[];
     updated_at: string | null;
}
