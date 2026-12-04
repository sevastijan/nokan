'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { SearchX } from 'lucide-react';
import { Button, EmptyState } from '@/components/ui';
import SingleTaskView from '@/app/components/SingleTaskView/SingleTaskView';
import TaskViewSkeleton from '@/app/components/SingleTaskView/TaskViewSkeleton';
import { useBoard } from '@/app/hooks/useBoard';
import { callRpc } from '@/app/store/rpcBaseQuery';
import { parseTaskKey } from '@/lib/task-key';
import { taskPath } from '@/lib/task-url';
import { canGoBackInApp } from '@/lib/nav-history';

/** First path segment value of a dynamic route parameter. */
function param(value: string | string[] | undefined): string {
     return decodeURIComponent((Array.isArray(value) ? value[0] : value) ?? '');
}

/**
 * A task on its own page: `/board/<boardId>/task/<key or id>`.
 * The board stays one click away; closing the task returns to it.
 */
export default function TaskPage() {
     const { t } = useTranslation();
     const router = useRouter();
     const params = useParams();
     const boardId = param(params.id);
     const taskRef = param(params.taskRef);

     const { board, statuses, loading, error } = useBoard(boardId);
     const [taskId, setTaskId] = useState<string | null>(null);
     const [notFound, setNotFound] = useState(false);

     const columns = useMemo(
          () =>
               [...(board?.columns ?? [])]
                    .map((c) => ({ ...c, tasks: (c.tasks || []).map((task) => ({ ...task, order: task.sort_order ?? 0 })).sort((a, b) => a.order - b.order) }))
                    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
          [board],
     );

     // The address holds a task key (NG-12) or, in older links, a task id
     useEffect(() => {
          setNotFound(false);
          if (!parseTaskKey(taskRef)) {
               setTaskId(taskRef);
               return;
          }
          let cancelled = false;
          setTaskId(null);
          callRpc('resolveTaskKey', { key: taskRef.toUpperCase() })
               .then(({ taskId: id, boardId: keyBoardId }) => {
                    if (cancelled) return;
                    if (keyBoardId !== boardId) router.replace(taskPath(keyBoardId, taskRef.toUpperCase()));
                    else setTaskId(id);
               })
               .catch(() => !cancelled && setNotFound(true));
          return () => {
               cancelled = true;
          };
     }, [taskRef, boardId, router]);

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

     if (notFound || (error && !loading)) {
          return (
               <div className="flex flex-1 items-center justify-center p-6">
                    <EmptyState
                         icon={<SearchX />}
                         title={t('taskPage.notFoundTitle')}
                         description={t('taskPage.notFoundText')}
                         action={
                              <Button variant="primary" onClick={backToBoard}>
                                   {t('taskPage.backToBoard')}
                              </Button>
                         }
                    />
               </div>
          );
     }

     if (!taskId || !board) {
          return (
               <div className="flex flex-1 flex-col bg-bg-surface">
                    <TaskViewSkeleton />
               </div>
          );
     }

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
