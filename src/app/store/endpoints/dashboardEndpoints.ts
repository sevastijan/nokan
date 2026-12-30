import { EndpointBuilder, BaseQueryFn } from '@reduxjs/toolkit/query';
import { rpc } from '../rpcBaseQuery';
import type { OverviewColumn, OverviewTask } from '@/lib/dashboard';

/** Task row loaded for the dashboard overview. */
export interface DashboardTask extends OverviewTask {
     due_date: string | null;
     priority: string | null;
     user_id: string | null;
     estimate_hours?: number | null;
     /** Day (YYYY-MM-DD) until which the task is hidden from the "Dziś" queue. */
     snoozed_until?: string | null;
}

/** Columns and top-level tasks of the given boards. */
export interface DashboardOverview {
     columns: OverviewColumn[];
     tasks: DashboardTask[];
}

export const dashboardEndpoints = (builder: EndpointBuilder<BaseQueryFn, string, string>) => ({
     /**
      * Loads what the dashboard needs about the user's boards: their columns and
      * their top-level tasks (no subtasks, light columns only).
      */
     getDashboardOverview: builder.query<DashboardOverview, string[]>({
          query: (boardIds) => rpc('getDashboardOverview', boardIds),
          providesTags: ['UserTasks'],
     }),
});
