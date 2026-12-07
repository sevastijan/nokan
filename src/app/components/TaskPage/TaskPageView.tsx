'use client';

import { useCallback, useEffect, useMemo } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { SearchX } from 'lucide-react';
import { Button, EmptyState } from '@/components/ui';
import SingleTaskView from '@/app/components/SingleTaskView/SingleTaskView';
import TaskViewSkeleton from '@/app/components/SingleTaskView/TaskViewSkeleton';
import { useBoard } from '@/app/hooks/useBoard';
import { taskPath } from '@/lib/task-url';
import { canGoBackInApp } from '@/lib/nav-history';

/** Props of {@link TaskNotFound}. */
export interface TaskNotFoundProps {
     /** Board to return to; without it the button leads to the dashboard. */
     boardId?: string | null;
}

/**
 * "No such task" screen. The same text is shown for a missing task and for one the
 * user cannot open, so a link never reveals whether a task exists.
 *
 * @param props - {@link TaskNotFoundProps}
 */
export function TaskNotFound({ boardId }: TaskNotFoundProps) {
     const { t } = useTranslation();
     const router = useRouter();
     return (
          <div className="flex flex-1 items-center justify-center p-6">
               <EmptyState
                    icon={<SearchX />}
                    title={t('taskPage.notFoundTitle')}
                    description={t('taskPage.notFoundText')}
                    action={
                         <Button variant="primary" onClick={() => router.push(boardId ? `/board/${boardId}` : '/dashboard')}>
                              {boardId ? t('taskPage.backToBoard') : t('taskPage.backToDashboard')}
                         </Button>
                    }
               />
          </div>
     );
}

/** Loading placeholder of a task page. */
export function TaskPageSkeleton() {
     return (
          <div className="flex flex-1 flex-col bg-bg-surface">
               <TaskViewSkeleton />
          </div>
     );
}

/** Props of {@link TaskPageView}. */
export interface TaskPageViewProps {
     /** Board the task belongs to. */
     boardId: string;
     /** Task id. */
     taskId: string;
}

/**
 * A task on its own page, shared by the short address `/t/<key>` and the
 * board-scoped `/board/<boardId>/task/<id>`. The board stays one click away;
 * closing the task returns to it. Once the task's key is known, the address bar
 * switches to the short link, so whatever the user copies from it is short.
 *
 * @param props - {@link TaskPageViewProps}
 */
export default function TaskPageView({ boardId, taskId }: TaskPageViewProps) {
     const router = useRouter();
     const pathname = usePathname();
     const { board, statuses, loading, error } = useBoard(boardId);

     const columns = useMemo(
          () =>
               [...(board?.columns ?? [])]
                    .map((c) => ({ ...c, tasks: (c.tasks || []).map((task) => ({ ...task, order: task.sort_order ?? 0 })).sort((a, b) => a.order - b.order) }))
                    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
          [board],
     );

     const taskKey = useMemo(() => columns.flatMap((c) => c.tasks).find((task) => task.id === taskId)?.key ?? null, [columns, taskId]);

     // Old and id-based addresses move to the short link without a new history entry
     useEffect(() => {
          if (!taskKey) return;
          const canonical = taskPath(boardId, taskKey);
          if (pathname !== canonical) router.replace(canonical);
     }, [taskKey, boardId, pathname, router]);

     const backToBoard = useCallback(() => router.push(`/board/${boardId}`), [router, boardId]);

     // Closing returns to wherever the task was opened from (dashboard, board, a story);
     // a task opened straight from a link has nothing to return to, so it goes to its board
     const leave = useCallback(() => {
          if (canGoBackInApp()) router.back();
          else backToBoard();
     }, [router, backToBoard]);

     const openTask = useCallback(
          (id: string) => {
               const key = columns.flatMap((c) => c.tasks).find((task) => task.id === id)?.key;
               router.push(taskPath(boardId, key || id));
          },
          [columns, boardId, router],
     );

     if (error && !loading) return <TaskNotFound boardId={boardId} />;
     if (!board) return <TaskPageSkeleton />;

     return (
          <SingleTaskView
               key={taskId}
               variant="page"
               taskId={taskId}
               mode="edit"
               boardId={boardId}
               columnId={columns.find((c) => c.tasks.some((task) => task.id === taskId))?.id}
               columns={columns}
               statuses={statuses}
               onClose={leave}
               onOpenTask={openTask}
          />
     );
}
