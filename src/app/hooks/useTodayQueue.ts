'use client';

import { useMemo } from 'react';
import { useGetCrmDealsQuery, useGetDashboardOverviewQuery, useGetMyBoardsQuery } from '@/app/store/apiSlice';
import { buildTodayQueue, countQueue } from '@/lib/today-queue';
import { useDisplayUser } from './useDisplayUser';
import { useNavAccess } from './useNavAccess';

/** How often new leads are looked for while Nokan is open. */
const LEADS_POLLING_MS = 60_000;
/** How often tasks are refreshed while Nokan is open. */
const TASKS_POLLING_MS = 120_000;

/**
 * Loads and builds the "Dziś" queue. The menu and the page share the cached data, so their counts always agree.
 *
 * @returns Queue, counts and the records behind them.
 */
export function useTodayQueue() {
     const { currentUser } = useDisplayUser();
     const { isOwner } = useNavAccess();
     const userId = currentUser?.id;

     const { data: boards, isLoading: boardsLoading } = useGetMyBoardsQuery(userId ?? '', { skip: !userId });
     const boardIds = useMemo(() => (boards ?? []).map((b) => b.id), [boards]);
     const { data: overview, isLoading: overviewLoading, refetch } = useGetDashboardOverviewQuery(boardIds, { skip: boardIds.length === 0, pollingInterval: TASKS_POLLING_MS });
     const { data: deals, isLoading: dealsLoading } = useGetCrmDealsQuery(undefined, { skip: !isOwner, pollingInterval: LEADS_POLLING_MS });

     const boardTitles = useMemo(() => Object.fromEntries((boards ?? []).map((b) => [b.id, b.title])) as Record<string, string>, [boards]);
     const columns = useMemo(() => overview?.columns ?? [], [overview]);
     const tasks = useMemo(() => overview?.tasks ?? [], [overview]);
     const groups = useMemo(() => buildTodayQueue({ deals: isOwner ? (deals ?? []) : [], columns, tasks, boardTitles, userId }), [deals, isOwner, columns, tasks, boardTitles, userId]);
     const counts = useMemo(() => countQueue(groups), [groups]);

     return { groups, counts, columns, tasks, boardTitles, boards: boards ?? [], userId, loading: !userId || boardsLoading || overviewLoading || dealsLoading, refetch };
}
