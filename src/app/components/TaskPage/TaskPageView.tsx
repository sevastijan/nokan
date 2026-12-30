'use client';

import { useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { SearchX } from 'lucide-react';
import { Button, EmptyState } from '@/components/ui';
import SingleTaskView from '@/app/components/SingleTaskView/SingleTaskView';
import TaskViewSkeleton from '@/app/components/SingleTaskView/TaskViewSkeleton';
import { BoardAvatar } from '@/app/components/Board/BoardAvatar';
import { ListRow } from '@/components/layout';
import { buttonVariants } from '@/components/ui/button';
import { useBoard } from '@/app/hooks/useBoard';
import { useDisplayUser } from '@/app/hooks/useDisplayUser';
import { usePhoneDetail } from '@/app/hooks/useSelectionParam';
import { useTaskDecisions } from '@/app/hooks/useTaskDecisions';
import type { Column, Task } from '@/app/types/globalTypes';
import { formatHours, getWaitingIds, splitColumn, taskDue, toOverviewColumns, toOverviewTask } from '@/lib/board-view';
import type { OverviewTask } from '@/lib/dashboard';
import { rememberTask } from '@/lib/resolved-tasks';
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
                         <Button variant="primary" onClick={() => router.push(boardId ? `/board/${boardId}` : '/boards')}>
                              {boardId ? t('taskPage.backToBoard') : t('taskPage.backToDashboard')}
                         </Button>
                    }
               />
          </div>
     );
}

/**
 * White sheet of the card, with the column of the board beside it where there is room.
 *
 * @param props.children - The card.
 * @param props.list - Cards of the same column.
 */
function TaskSheet({ children, list }: { children: ReactNode; list?: ReactNode }) {
     usePhoneDetail(true);
     return (
          <div className="relative flex h-dvh min-h-0 overflow-hidden">
               <div className="hidden w-[320px] shrink-0 flex-col lg:flex 2xl:w-[380px]">{list}</div>
               <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-bg-surface md:my-3 md:mr-3 md:overflow-hidden md:rounded-lg">{children}</section>
          </div>
     );
}

/** Props of {@link ColumnList}. */
interface ColumnListProps {
     boardId: string;
     boardTitle: string;
     column?: Column;
     waiting: ReadonlySet<string>;
     userId?: string;
     selectedId: string;
     onOpen: (taskId: string) => void;
}

/**
 * Card of the column as a plain row, lighter than on the board.
 *
 * @param props.task - Card.
 * @param props.selected - Whether it is the open one.
 * @param props.onOpen - Opens it in the sheet.
 */
function TaskRow({ task, selected, onOpen }: { task: Task; selected: boolean; onOpen: (taskId: string) => void }) {
     const due = taskDue(task);
     return (
          <ListRow
               leading={<></>}
               wrap
               title={task.title?.trim() || 'Bez tytułu'}
               subtitle={
                    <span className="flex justify-between gap-3 tabular-nums">
                         {[task.key, formatHours(task.estimate_hours)].filter(Boolean).join(', ')}
                         {due && <span className={due.late ? 'text-warning' : undefined}>{due.label}</span>}
                    </span>
               }
               selected={selected}
               onSelect={() => onOpen(task.id)}
          />
     );
}

/** Cards of the open card's column, so the next one is one click away. */
function ColumnList({ boardId, boardTitle, column, waiting, userId, selectedId, onOpen }: ColumnListProps) {
     const parts = useMemo(() => (column ? splitColumn({ ...column, tasks: column.tasks.filter((task) => !task.parent_id || task.id === selectedId) }, waiting, userId) : []), [column, waiting, userId, selectedId]);
     const listRef = useRef<HTMLDivElement>(null);
     useEffect(() => {
          listRef.current?.querySelector('[data-selected]')?.scrollIntoView({ block: 'nearest' });
     }, [selectedId, parts.length]);

     return (
          <>
               <header className="flex flex-col gap-1 px-4 pt-[18px] pb-2 pl-3">
                    <Link href={`/board/${boardId}`} className="flex min-h-control-sm min-w-0 items-center gap-2.5 rounded-md text-title text-fg hover:underline hover:underline-offset-4">
                         <BoardAvatar boardId={boardId} title={boardTitle} size="lg" />
                         <span className="truncate">{boardTitle}</span>
                    </Link>
               </header>
               <div className="flex items-baseline justify-between px-4 pt-1.5 pb-2 pl-3">
                    <h2 className="font-semibold text-fg">{column?.title}</h2>
                    <span className="text-small text-fg-muted tabular-nums">{parts.reduce((sum, part) => sum + part.tasks.length, 0)}</span>
               </div>
               <div ref={listRef} className="relative min-h-0 flex-1 overflow-y-auto pb-4 pl-3 scrollbar-none">
                    {parts.map((part) => (
                         <div key={part.id} className="pb-2">
                              {part.title && (
                                   <h3 className="flex items-center gap-2 px-3 pt-1 pb-1 text-small font-medium text-fg-muted">
                                        {part.id === 'waiting' && <span aria-hidden className="size-2 rounded-full bg-accent" />}
                                        {part.title}
                                   </h3>
                              )}
                              {part.tasks.map((task) => (
                                   <TaskRow key={task.id} task={task} selected={task.id === selectedId} onOpen={onOpen} />
                              ))}
                         </div>
                    ))}
               </div>
          </>
     );
}

/** Loading placeholder of a task page. */
export function TaskPageSkeleton() {
     return (
          <TaskSheet>
               <TaskViewSkeleton />
          </TaskSheet>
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
     const { currentUser } = useDisplayUser();
     const userId = currentUser?.id;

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

     const pathOf = useCallback(
          (id: string) => {
               const key = columns.flatMap((c) => c.tasks).find((task) => task.id === id)?.key;
               if (key) rememberTask(key, { taskId: id, boardId });
               return taskPath(boardId, key || id);
          },
          [columns, boardId],
     );
     const openTask = useCallback((id: string) => router.push(pathOf(id)), [pathOf, router]);
     // Going through the column replaces the address, so closing still returns to the board
     const switchTask = useCallback((id: string) => router.replace(pathOf(id)), [pathOf, router]);

     const waiting = useMemo(() => getWaitingIds(columns, boardId, userId), [columns, boardId, userId]);
     const overviewColumns = useMemo(() => toOverviewColumns(columns, boardId), [columns, boardId]);
     const column = columns.find((c) => c.tasks.some((task) => task.id === taskId));
     const card = column?.tasks.find((task) => task.id === taskId);

     const { accept, reject, dialog } = useTaskDecisions<{ task: OverviewTask }>({
          columns: overviewColumns,
          userId,
          onLeave: leave,
          onRestore: ({ task }) => router.push(pathOf(task.id)),
     });
     const subject = card ? { task: { ...toOverviewTask(card), board_id: boardId, column_id: column?.id ?? null } } : null;
     const bar =
          subject && waiting.has(taskId) ? (
               <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-t border-border px-5 pt-3.5 pb-[calc(14px+env(safe-area-inset-bottom))] md:px-8 md:pb-3.5">
                    <Button variant="decision" size="lg" className="h-11 px-5 max-md:h-[52px] max-md:flex-1" onClick={() => accept(subject)}>
                         Akceptuj
                    </Button>
                    <Button variant="secondary" className="h-11 max-md:h-[52px]" onClick={() => reject(subject)}>
                         <span>
                              Odrzuć<span className="max-md:sr-only"> z powodem</span>
                         </span>
                    </Button>
                    {card?.agent_output_url && (
                         <a href={card.agent_output_url} target="_blank" rel="noreferrer" className={buttonVariants({ variant: 'ghost', size: 'md', className: 'h-11 max-md:h-[52px]' })}>
                              Otwórz wynik
                         </a>
                    )}
               </div>
          ) : undefined;

     if (error && !loading) return <TaskNotFound boardId={boardId} />;
     if (!board) return <TaskPageSkeleton />;

     return (
          <TaskSheet list={<ColumnList boardId={boardId} boardTitle={board.title} column={column} waiting={waiting} userId={userId} selectedId={taskId} onOpen={switchTask} />}>
               <SingleTaskView key={taskId} variant="page" taskId={taskId} mode="edit" boardId={boardId} columnId={column?.id} columns={columns} statuses={statuses} onClose={leave} onOpenTask={openTask} waiting={waiting.has(taskId)} footer={bar} />
               {dialog}
          </TaskSheet>
     );
}
