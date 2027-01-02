/**
 * RTK Query endpoints of manual tests: runs of a board (owner) and the tester's own runs.
 */

import { EndpointBuilder, BaseQueryFn } from '@reduxjs/toolkit/query';
import type { NewRunInput } from '@/server/testing/runs';
import type { OwnerTestRun, TestImage, TestOverview, TestRunDetail, TestRunSummary, TestStatus } from '@/app/types/testingTypes';
import { rpc } from '../rpcBaseQuery';

/** One cache tag is enough: every change touches the numbers of a run. */
const TAGS = ['TestRun' as const];

export const testingEndpoints = (builder: EndpointBuilder<BaseQueryFn, string, string>) => ({
     // Owner
     getTestOverview: builder.query<TestOverview, string>({ query: (boardId) => rpc('getTestOverview', boardId), providesTags: TAGS }),
     getTestRun: builder.query<TestRunDetail<OwnerTestRun>, string>({ query: (id) => rpc('getTestRun', id), providesTags: TAGS }),
     importTestScenarios: builder.mutation<{ count: number }, { board_id: string; page_id: string }>({ query: (input) => rpc('importTestScenarios', input), invalidatesTags: TAGS }),
     createTestRun: builder.mutation<{ run: OwnerTestRun; email_sent: boolean }, NewRunInput>({ query: (input) => rpc('createTestRun', input), invalidatesTags: TAGS }),
     updateTestRun: builder.mutation<{ email_sent: boolean }, { id: string; closed?: boolean; instructions?: string | null; resend?: boolean }>({ query: (input) => rpc('updateTestRun', input), invalidatesTags: TAGS }),
     deleteTestRun: builder.mutation<null, string>({ query: (id) => rpc('deleteTestRun', id), invalidatesTags: TAGS }),
     createTaskFromTestResult: builder.mutation<{ task_id: string }, string>({ query: (id) => rpc('createTaskFromTestResult', id), invalidatesTags: ['TestRun', 'Board'] }),

     // Tester
     getMyTestRuns: builder.query<TestRunSummary[], void>({ query: () => rpc('getMyTestRuns', undefined), providesTags: TAGS }),
     getMyTestRun: builder.query<TestRunDetail, string>({ query: (id) => rpc('getMyTestRun', id), providesTags: TAGS }),
     saveTestResult: builder.mutation<{ finished: boolean }, { result_id: string; status: TestStatus; note?: string | null; device?: string | null }>({ query: (input) => rpc('saveTestResult', input), invalidatesTags: TAGS }),
     removeTestImage: builder.mutation<null, { result_id: string; url: string }>({ query: (input) => rpc('removeTestImage', input), invalidatesTags: TAGS }),
     addTestImage: builder.mutation<TestImage, { resultId: string; slot: number | null; file: File }>({
          async queryFn({ resultId, slot, file }) {
               const form = new FormData();
               form.append('file', file);
               form.append('resultId', resultId);
               if (slot !== null) form.append('slot', String(slot));
               try {
                    const response = await fetch('/api/testing/images', { method: 'POST', body: form });
                    const data = await response.json();
                    return response.ok ? { data } : { error: { status: response.status, error: data.error } };
               } catch {
                    return { error: { status: 'FETCH_ERROR', error: 'Brak połączenia.' } };
               }
          },
          invalidatesTags: TAGS,
     }),
});
