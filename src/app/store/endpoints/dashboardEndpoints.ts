import { EndpointBuilder, BaseQueryFn } from '@reduxjs/toolkit/query';
import { getSupabase } from '@/app/lib/supabase';
import type { OverviewColumn, OverviewTask } from '@/lib/dashboard';

/** Task row loaded for the dashboard overview. */
export interface DashboardTask extends OverviewTask {
     due_date: string | null;
     priority: string | null;
     user_id: string | null;
}

/** Columns and top-level tasks of the given boards. */
export interface DashboardOverview {
     columns: OverviewColumn[];
     tasks: DashboardTask[];
}

export const dashboardEndpoints = (builder: EndpointBuilder<BaseQueryFn, string, string>) => ({
     /**
      * Loads what the dashboard needs about the user's boards in two queries: their columns
      * and their top-level tasks (no subtasks, light columns only).
      */
     getDashboardOverview: builder.query<DashboardOverview, string[]>({
          async queryFn(boardIds) {
               if (boardIds.length === 0) return { data: { columns: [], tasks: [] } };
               try {
                    const [columnsRes, tasksRes] = await Promise.all([
                         getSupabase().from('columns').select('id, board_id, title, order').in('board_id', boardIds),
                         getSupabase()
                              .from('tasks')
                              .select('id, title, board_id, column_id, completed, updated_at, due_date, priority, user_id, agent_autonomy, agent_output_url')
                              .in('board_id', boardIds)
                              .is('parent_id', null),
                    ]);
                    if (columnsRes.error) throw columnsRes.error;
                    if (tasksRes.error) throw tasksRes.error;
                    return { data: { columns: (columnsRes.data ?? []) as OverviewColumn[], tasks: (tasksRes.data ?? []) as DashboardTask[] } };
               } catch (err) {
                    const error = err as Error;
                    console.error('[apiSlice.getDashboardOverview] error:', error);
                    return { error: { status: 'CUSTOM_ERROR', error: error.message } };
               }
          },
          providesTags: ['UserTasks'],
     }),
});
