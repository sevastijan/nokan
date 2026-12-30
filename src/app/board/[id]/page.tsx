'use client';

import dynamic from 'next/dynamic';

import { useEffect, useState, useCallback, useRef, useLayoutEffect, Suspense, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { callRpc } from '@/app/store/rpcBaseQuery';
import { triggerSlackNotification } from '@/app/lib/slackNotification';
import { useBoard } from '@/app/hooks/useBoard';
import Column from '@/app/components/Column';
import Loader from '@/app/components/Loader';
import { getPriorities } from '@/app/lib/api';
import { Column as ColumnType, User, Priority, AssigneeOption, TaskTypeFilter } from '@/app/types/globalTypes';
import BoardHeader from '@/app/components/Board/BoardHeader';
import { getSubtaskPreference } from '@/app/hooks/useSubtaskPreference';
import { useGetCurrentUserQuery } from '@/app/store/apiSlice';
import { AlertTriangle, X } from 'lucide-react';
import { Badge, Button, EmptyState, IconButton, SegmentedControl } from '@/components/ui';
import SingleTaskView from '@/app/components/SingleTaskView/SingleTaskView';
import { getWaitingIds, insertTask, splitColumn } from '@/lib/board-view';
import { getColumnRole } from '@/lib/dashboard';
import { cn } from '@/lib/utils';
import { rememberTask } from '@/lib/resolved-tasks';
import { boardScrollKey, taskPath } from '@/lib/task-url';

const ListView = dynamic(() => import('@/app/components/ListView/ListView'));

const AddColumnPopup = dynamic(() => import('@/app/components/TaskColumn/AddColumnPopup'), {
     loading: () => <div className="text-fg-muted">{/* Loading */}</div>,
});

const BoardNotesModal = dynamic(() => import('@/app/components/Board/BoardNotesModal'), {
     loading: () => <div className="text-fg-muted">{/* Loading notes */}</div>,
     ssr: false,
});

const ApiTokensModal = dynamic(() => import('@/app/components/Board/ApiTokensModal'), {
     loading: () => <div className="text-fg-muted">{/* Loading */}</div>,
     ssr: false,
});

export default function Page() {
     const { t } = useTranslation();
     const params = useParams();
     const router = useRouter();
     const searchParams = useSearchParams();
     const { data: session, status } = useSession();

     const boardId = Array.isArray(params.id) ? params.id[0] : params.id;

     const {
          board,
          statuses,
          loading: boardLoading,
          error: boardError,
          fetchBoardData,
          handleUpdateBoardTitle,
          handleAddColumn,
          handleRemoveColumn,
          handleUpdateColumnTitle,
          handleRemoveTask,
     } = useBoard(boardId || '');

     const [localColumns, setLocalColumns] = useState<ColumnType[]>([]);
     const [boardTitle, setBoardTitle] = useState('');
     const [isPopupOpen, setIsPopupOpen] = useState(false);
     const [newColumnTitle, setNewColumnTitle] = useState('');
     const [isAddingColumn, setIsAddingColumn] = useState(false);
     const [addTaskColumnId, setAddTaskColumnId] = useState<string | null>(null);
     const [currentUser, setCurrentUser] = useState<User | null>(null);
     const [priorities, setPriorities] = useState<Priority[]>([]);
     const [viewMode, setViewMode] = useState<'columns' | 'list'>('columns');
     const [searchTerm, setSearchTerm] = useState('');
     const [filterPriority, setFilterPriority] = useState<string | null>(null);
     const [filterAssignee, setFilterAssignee] = useState<string | null>(null);
     const [filterType, setFilterType] = useState<TaskTypeFilter>('all');
     const [showSubtasks, setShowSubtasks] = useState(false);
     const [notesOpen, setNotesOpen] = useState(false);
     const [apiTokensOpen, setApiTokensOpen] = useState(false);

     const prevBoardIdRef = useRef<string | null>(null);
     const columnsContainerRef = useRef<HTMLDivElement>(null);
     const savedScrollPosition = useRef<{ x: number; y: number } | null>(null);
     const columnScrollRefs = useRef<Map<string, HTMLDivElement>>(new Map());
     const savedColumnScrollPositions = useRef<Map<string, number>>(new Map());


     const handleOpenNotes = () => setNotesOpen(true);
     const handleCloseNotes = () => setNotesOpen(false);
     const handleOpenApiTokens = () => setApiTokensOpen(true);
     const handleCloseApiTokens = () => setApiTokensOpen(false);

     useEffect(() => {
          const assigneeFromUrl = searchParams.get('assignee');
          if (assigneeFromUrl) {
               setFilterAssignee(assigneeFromUrl);
          }
          // eslint-disable-next-line react-hooks/exhaustive-deps
     }, []);

     const handleFilterByAssignee = useCallback(
          (assigneeId: string) => {
               const params = new URLSearchParams(searchParams.toString());

               if (filterAssignee === assigneeId) {
                    setFilterAssignee(null);
                    params.delete('assignee');
                    toast.info(t('board.filterRemoved'));
               } else {
                    setFilterAssignee(assigneeId);
                    params.set('assignee', assigneeId);
                    toast.success(t('board.filteringTasks'), {
                         duration: 2000,
                    });
               }

               const newUrl = params.toString() ? `${window.location.pathname}?${params.toString()}` : window.location.pathname;
               router.replace(newUrl, { scroll: false });

               if (columnsContainerRef.current) {
                    columnsContainerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
               }
          },
          [filterAssignee, searchParams, router],
     );

     useEffect(() => {
          if (!board) return;

          if (prevBoardIdRef.current !== board.id) {
               prevBoardIdRef.current = board.id;
               setBoardTitle(board.title);
          }
          const sortedCols = board.columns
               .map((c) => ({
                    ...c,
                    tasks: (c.tasks || []).map((t) => ({ ...t, order: t.sort_order ?? 0 })).sort((a, b) => a.order - b.order),
               }))
               .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

          setLocalColumns(sortedCols);
     }, [board]);

     useEffect(() => {
          getPriorities()
               .then(setPriorities)
               .catch(() => {
                    setPriorities([
                         { id: 'low', label: t('priority.low'), color: '#10b981' },
                         { id: 'medium', label: t('priority.medium'), color: '#eab308' },
                         { id: 'high', label: t('priority.high'), color: '#ef4444' },
                         { id: 'urgent', label: t('priority.urgent'), color: '#dc2626' },
                    ]);
               });
     }, []);

     const { data: sessionUser } = useGetCurrentUserQuery({ user: session?.user ?? undefined }, { skip: !session?.user?.email });
     useEffect(() => {
          if (!sessionUser) return;
          setCurrentUser({
               ...sessionUser,
               image: sessionUser.image || undefined,
               custom_name: sessionUser.custom_name || undefined,
               custom_image: sessionUser.custom_image || undefined,
               role: sessionUser.role || undefined,
          });
     }, [sessionUser]);

     useEffect(() => {
          if (currentUser?.id) {
               setShowSubtasks(getSubtaskPreference(currentUser.id));
          }
     }, [currentUser?.id]);

     useEffect(() => {
          if (status === 'unauthenticated') router.push('/auth/signin');
     }, [status, router]);

     // The server answers 404 for boards the user cannot open
     const accessDenied = !!boardError && typeof boardError === 'object' && 'status' in boardError && boardError.status === 404;

     // Same rule the API route enforces: board creator, or a global management role.
     const canManageApiTokens =
          (!!board?.user_id && board.user_id === currentUser?.id) ||
          currentUser?.role === 'OWNER' ||
          currentUser?.role === 'PROJECT_MANAGER';

     // Older links carry the task in `?task=`; the task has its own page now
     const taskParam = searchParams.get('task');
     useEffect(() => {
          if (taskParam && boardId) router.replace(taskPath(boardId, taskParam));
     }, [taskParam, boardId, router]);

     const saveScrollPosition = useCallback(() => {
          if (columnsContainerRef.current) {
               savedScrollPosition.current = {
                    x: columnsContainerRef.current.scrollLeft,
                    y: columnsContainerRef.current.scrollTop,
               };
          }
          columnScrollRefs.current.forEach((el, colId) => {
               if (el) {
                    savedColumnScrollPositions.current.set(colId, el.scrollTop);
               }
          });
     }, []);

     const registerColumnScrollRef = useCallback((colId: string, el: HTMLDivElement | null) => {
          if (el) {
               columnScrollRefs.current.set(colId, el);
          } else {
               columnScrollRefs.current.delete(colId);
          }
     }, []);

     // Coming back from a task page: pick up the scroll position saved when the task was opened
     const scrollRestoredRef = useRef(false);
     useLayoutEffect(() => {
          if (scrollRestoredRef.current || !boardId || localColumns.length === 0) return;
          scrollRestoredRef.current = true;
          try {
               const raw = sessionStorage.getItem(boardScrollKey(boardId));
               if (!raw) return;
               sessionStorage.removeItem(boardScrollKey(boardId));
               const saved = JSON.parse(raw) as { board: { x: number; y: number } | null; columns: [string, number][] };
               savedScrollPosition.current = saved.board;
               savedColumnScrollPositions.current = new Map(saved.columns);
          } catch {
               // Nothing usable saved
          }
     }, [localColumns, boardId]);

     useLayoutEffect(() => {
          const restoreScroll = () => {
               if (savedScrollPosition.current && columnsContainerRef.current) {
                    columnsContainerRef.current.scrollLeft = savedScrollPosition.current.x;
                    columnsContainerRef.current.scrollTop = savedScrollPosition.current.y;
               }
               if (savedColumnScrollPositions.current.size > 0) {
                    savedColumnScrollPositions.current.forEach((scrollTop, colId) => {
                         const el = columnScrollRefs.current.get(colId);
                         if (el) {
                              el.scrollTop = scrollTop;
                         }
                    });
               }
          };

          restoreScroll();

          const timeouts = [0, 50, 100, 200].map((delay) => setTimeout(restoreScroll, delay));

          const clearTimeout2 = setTimeout(() => {
               savedScrollPosition.current = null;
               savedColumnScrollPositions.current.clear();
          }, 250);

          return () => {
               timeouts.forEach(clearTimeout);
               clearTimeout(clearTimeout2);
          };
     }, [localColumns]);

     const filteredColumns = useMemo(() => {
          return localColumns.map((col) => {
               const filteredTasks = (col.tasks || []).filter((task) => {
                    // Hide subtasks unless the user toggled them visible
                    if (task.parent_id && !showSubtasks) return false;

                    if (searchTerm) {
                         const term = searchTerm.toLowerCase();
                         if (!task.title?.toLowerCase().includes(term) && !task.description?.toLowerCase().includes(term) && !task.key?.toLowerCase().includes(term)) return false;
                    }
                    if (filterPriority && task.priority !== filterPriority) return false;
                    if (filterAssignee) {
                         const hasAssignee = (task.collaborators || []).some((c) => c.id === filterAssignee);
                         if (!hasAssignee) return false;
                    }
                    if (filterType !== 'all') {
                         const taskType = task.type || 'task';
                         if (taskType !== filterType) return false;
                    }
                    return true;
               });
               return { ...col, tasks: filteredTasks };
          });
     }, [localColumns, searchTerm, filterPriority, filterAssignee, filterType, showSubtasks]);

     const waiting = useMemo(() => getWaitingIds(localColumns, boardId ?? '', currentUser?.id), [localColumns, boardId, currentUser?.id]);
     const viewColumns = useMemo(() => filteredColumns.map((column) => ({ column, parts: splitColumn(column, waiting, currentUser?.id) })), [filteredColumns, waiting, currentUser?.id]);

     // Phones show one column at a time, first the one where something waits
     const [pickedColumn, setPickedColumn] = useState<string | null>(null);
     const phoneColumn = useMemo(() => {
          if (pickedColumn && localColumns.some((c) => c.id === pickedColumn)) return pickedColumn;
          return (localColumns.find((c) => c.tasks.some((task) => waiting.has(task.id))) ?? localColumns.find((c) => getColumnRole(c.title ?? '') === 'progress') ?? localColumns[0])?.id ?? null;
     }, [pickedColumn, localColumns, waiting]);

     const onDragEnd = useCallback(
          async (result: DropResult) => {
               const { source, destination, type } = result;
               if (!destination) return;
               if (source.droppableId === destination.droppableId && source.index === destination.index) return;

               if (type === 'COLUMN') {
                    const cols = Array.from(localColumns);
                    const [moved] = cols.splice(source.index, 1);
                    cols.splice(destination.index, 0, moved);
                    setLocalColumns(cols);

                    try {
                         await callRpc('reorderColumns', { boardId: boardId!, columnIds: cols.map((c) => c.id) });
                    } catch (err) {
                         console.error('Error updating column order:', err);
                    }
                    await fetchBoardData();
                    return;
               }

               if (type === 'TASK') {
                    const cols = Array.from(localColumns);
                    const srcCol = cols.find((c) => c.id === source.droppableId);
                    const dstCol = cols.find((c) => c.id === destination.droppableId);
                    if (!srcCol || !dstCol) return;

                    // The screen shows cards filtered and split into parts, so indexes are read from the view
                    const movedTask = (srcCol.tasks || []).find((t) => t.id === result.draggableId);
                    if (!movedTask) return;
                    const srcTasks = srcCol.tasks.filter((t) => t.id !== movedTask.id);

                    const isSameColumn = srcCol.id === dstCol.id;
                    const visible = (viewColumns.find((v) => v.column.id === dstCol.id)?.parts ?? []).flatMap((part) => part.tasks).filter((t) => t.id !== movedTask.id);
                    const dstTasks = insertTask(isSameColumn ? srcTasks : dstCol.tasks || [], visible, movedTask, destination.index);

                    if (isSameColumn) {
                         const updatedTasks = dstTasks.map((t, i) => ({ ...t, order: i, sort_order: i }));
                         const srcColIndex = cols.findIndex((c) => c.id === srcCol.id);
                         cols[srcColIndex] = { ...cols[srcColIndex], tasks: updatedTasks };
                         setLocalColumns([...cols]);

                         try {
                              await callRpc('reorderTasks', { boardId: boardId!, tasks: updatedTasks.map((t) => ({ id: t.id, sort_order: t.order })) });
                         } catch (err) {
                              console.error('[DnD] Exception:', err);
                         }
                    } else {
                         // Block story with incomplete subtasks from Done column BEFORE moving
                         const isDoneColumn = getColumnRole(dstCol.title ?? '') === 'done';
                         const isTaskNotCompleted = !movedTask.completed;

                         if (isDoneColumn && isTaskNotCompleted && movedTask.type === 'story') {
                              const storySubtasks = await callRpc('getSubtasks', { storyId: movedTask.id });
                              const incompleteCount = storySubtasks?.filter((s) => !s.completed).length || 0;
                              if (incompleteCount > 0) {
                                   toast.warning(t('task.cannotCompleteStory', { count: incompleteCount }), {
                                        description: t('completion.completeSubtasksBefore'),
                                   });
                                   return;
                              }
                         }

                         const updatedSrc = srcTasks.map((t, i) => ({ ...t, order: i, sort_order: i }));
                         const updatedDst = dstTasks.map((t, i) => ({
                              ...t,
                              order: i,
                              sort_order: i,
                              column_id: dstCol.id,
                         }));

                         const srcColIndex = cols.findIndex((c) => c.id === srcCol.id);
                         const dstColIndex = cols.findIndex((c) => c.id === dstCol.id);
                         cols[srcColIndex] = { ...cols[srcColIndex], tasks: updatedSrc };
                         cols[dstColIndex] = { ...cols[dstColIndex], tasks: updatedDst };
                         setLocalColumns([...cols]);

                         try {
                              // Sync status with column: the status whose label matches the destination column
                              const matchingStatus = statuses.find((s) => s.label.toLowerCase() === dstCol.title?.toLowerCase());
                              await callRpc('reorderTasks', {
                                   boardId: boardId!,
                                   tasks: [...updatedSrc.map((t) => ({ id: t.id, sort_order: t.order })), ...updatedDst.map((t) => ({ id: t.id, sort_order: t.order, column_id: dstCol.id }))],
                                   statusChange: matchingStatus ? { taskId: movedTask.id, statusId: matchingStatus.id } : undefined,
                              });

                              // Slack notification for column change
                              if (currentUser?.id && boardId) {
                                   triggerSlackNotification({
                                        boardId,
                                        taskId: movedTask.id,
                                        taskTitle: movedTask.title || 'zadanie',
                                        changeType: 'status',
                                        changedBy: currentUser.id,
                                        details: `${srcCol.title} → ${dstCol.title}`,
                                   });
                              }

                              // The server completes a task that lands in a done column (and reopens one that leaves it)
                              if (isDoneColumn && isTaskNotCompleted) toast.success(t('completion.markedComplete'));
                         } catch (err) {
                              console.error('[DnD] Exception:', err);
                         }
                    }

                    await fetchBoardData();
               }
          },
          [localColumns, viewColumns, fetchBoardData],
     );

     const onBoardTitleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
          setBoardTitle(e.target.value);
     }, []);

     const onBoardTitleBlur = useCallback(() => {
          const trimmed = boardTitle.trim();
          if (trimmed && trimmed !== board?.title) handleUpdateBoardTitle(trimmed);
     }, [boardTitle, board?.title, handleUpdateBoardTitle]);

     const openAddColumn = useCallback(() => setIsPopupOpen(true), []);
     const closeAddColumn = useCallback(() => setIsPopupOpen(false), []);

     const onAddColumn = useCallback(async () => {
          if (!newColumnTitle.trim()) return;
          setIsAddingColumn(true);
          await handleAddColumn(newColumnTitle.trim());
          setNewColumnTitle('');
          setIsPopupOpen(false);
          await fetchBoardData();
          setIsAddingColumn(false);
     }, [newColumnTitle, handleAddColumn, fetchBoardData]);

     const openAddTask = useCallback(
          (colId: string) => {
               saveScrollPosition();
               setAddTaskColumnId(colId);
          },
          [saveScrollPosition],
     );

     /** A new task starts in the first column of the queue. */
     const addTask = useCallback(() => {
          const column = localColumns.find((c) => getColumnRole(c.title ?? '') === 'queue') ?? localColumns[0];
          if (column) openAddTask(column.id);
          else openAddColumn();
     }, [localColumns, openAddTask, openAddColumn]);

     const onTaskRemoved = useCallback(
          async (columnId: string, taskId: string) => {
               await handleRemoveTask(columnId, taskId);
               setLocalColumns((cols) => cols.map((c) => (c.id === columnId ? { ...c, tasks: c.tasks.filter((t) => t.id !== taskId) } : c)));
          },
          [handleRemoveTask],
     );

     const assigneesList = useMemo<AssigneeOption[]>(() => {
          if (!board) return [];
          const list: AssigneeOption[] = [];
          const seenIds = new Set<string>();

          board.columns.forEach((col) => {
               (col.tasks || []).forEach((task) => {
                    (task.collaborators || []).forEach((collab) => {
                         if (collab.id && !seenIds.has(collab.id)) {
                              seenIds.add(collab.id);
                              list.push({
                                   id: collab.id,
                                   name: collab.custom_name || collab.name || collab.email || 'User',
                                   image: collab.custom_image || collab.image || undefined,
                              });
                         }
                    });
               });
          });

          return list;
     }, [board]);

     const currentColumnId = useMemo(() => {
          return addTaskColumnId;
     }, [addTaskColumnId]);

     const handleOpenTaskDetail = useCallback(
          (taskId: string) => {
               if (!boardId) return;
               saveScrollPosition();
               // Kept for the way back: the board is rebuilt when the task page closes
               try {
                    sessionStorage.setItem(
                         boardScrollKey(boardId),
                         JSON.stringify({ board: savedScrollPosition.current, columns: [...savedColumnScrollPositions.current] }),
                    );
               } catch {
                    // Storage unavailable: the board simply opens at the top
               }
               const key = localColumns.flatMap((c) => c.tasks).find((t) => t.id === taskId)?.key;
               if (key) rememberTask(key, { taskId, boardId });
               router.push(taskPath(boardId, key || taskId));
          },
          [saveScrollPosition, router, localColumns, boardId],
     );

     const handleCloseTaskView = useCallback(() => {
          saveScrollPosition();
          setAddTaskColumnId(null);

          const params = new URLSearchParams(searchParams.toString());
          if (params.has('task')) {
               params.delete('task');
               const newUrl = params.toString() ? `${window.location.pathname}?${params.toString()}` : window.location.pathname;
               router.replace(newUrl, { scroll: false });
          }

          fetchBoardData();
     }, [saveScrollPosition, searchParams, router, fetchBoardData]);

     const activeFilteredAssignee = useMemo(() => {
          return assigneesList.find((a) => a.id === filterAssignee);
     }, [assigneesList, filterAssignee]);

     if (!boardId) {
          return (
               <div className="min-h-screen flex items-center justify-center bg-bg-app text-fg">
                    <div className="text-center">
                         <h2 className="text-2xl font-bold text-danger mb-4">{t('board.noBoardId')}</h2>
                         <button onClick={() => router.push('/boards')} className="px-6 py-3 bg-fg hover:opacity-90 text-bg-surface font-medium rounded-xl transition">
                              {t('board.backToDashboard')}
                         </button>
                    </div>
               </div>
          );
     }

     if (accessDenied) {
          return (
               <div className="min-h-screen flex items-center justify-center bg-bg-app text-fg">
                    <div className="text-center">
                         <h2 className="text-2xl font-bold text-danger mb-2">{t('board.accessDenied', 'Brak dostępu')}</h2>
                         <p className="text-fg-muted mb-6">{t('board.accessDeniedDesc', 'Nie masz uprawnień do tej tablicy.')}</p>
                         <button onClick={() => router.push('/boards')} className="px-6 py-3 bg-fg hover:opacity-90 text-bg-surface font-medium rounded-xl transition">
                              {t('board.backToDashboard')}
                         </button>
                    </div>
               </div>
          );
     }

     if (status === 'loading' || !session || !currentUser || boardLoading || !board) {
          return <Loader text={t('board.loading')} />;
     }

     if (boardError) {
          return (
               <div className="flex flex-1 items-center justify-center">
                    <EmptyState
                         icon={<AlertTriangle />}
                         title={t('board.loadingError')}
                         action={
                              <Button variant="primary" onClick={() => router.push('/boards')}>
                                   {t('board.backToDashboard')}
                              </Button>
                         }
                    />
               </div>
          );
     }

     return (
          <div className="flex h-dvh min-h-0 flex-1 flex-col">
               <BoardHeader
                    boardTitle={boardTitle}
                    boardKey={board?.key}
                    onTitleChange={onBoardTitleChange}
                    onTitleBlur={onBoardTitleBlur}
                    onAddColumn={openAddColumn}
                    onAddTask={addTask}
                    viewMode={viewMode}
                    onViewModeChange={setViewMode}
                    searchTerm={searchTerm}
                    onSearchChange={setSearchTerm}
                    priorities={priorities.map((p) => ({ id: p.id, label: p.label, color: p.color }))}
                    filterPriority={filterPriority}
                    onFilterPriorityChange={setFilterPriority}
                    assignees={assigneesList}
                    filterAssignee={filterAssignee}
                    onFilterAssigneeChange={setFilterAssignee}
                    filterType={filterType}
                    onFilterTypeChange={setFilterType}
                    boardId={boardId}
                    currentUserId={currentUser?.id}
                    boardOwnerId={board?.user_id}
                    onOpenNotes={handleOpenNotes}
                    onOpenApiTokens={handleOpenApiTokens}
                    showSubtasks={showSubtasks}
                    onShowSubtasksChange={setShowSubtasks}
               />
               {filterAssignee && activeFilteredAssignee && (
                    <div className="px-5 pb-2 md:pl-3">
                         <Badge tone="outline" className="h-7 gap-2 pr-1 text-small">
                              Filtr: <span className="text-fg">{activeFilteredAssignee.name}</span>
                              <IconButton aria-label={t('common.clearFilters')} size="sm" className="size-5" icon={<X />} onClick={() => handleFilterByAssignee(filterAssignee)} />
                         </Badge>
                    </div>
               )}
               {viewMode === 'columns' ? (
                    <>
                         <div className="shrink-0 overflow-x-auto px-5 py-1.5 [scrollbar-width:none] md:hidden">
                              <SegmentedControl
                                   aria-label="Kolumna"
                                   value={phoneColumn ?? ''}
                                   onChange={setPickedColumn}
                                   options={viewColumns.map(({ column, parts }) => ({ value: column.id, label: `${column.title} ${parts.reduce((sum, part) => sum + part.tasks.length, 0)}` }))}
                              />
                         </div>
                         <DragDropContext onDragEnd={onDragEnd}>
                              <Droppable droppableId="all-columns" direction="horizontal" type="COLUMN">
                                   {(provider) => (
                                        <div
                                             ref={(el) => {
                                                  provider.innerRef(el);
                                                  columnsContainerRef.current = el;
                                             }}
                                             {...provider.droppableProps}
                                             className="flex min-h-0 flex-1 overflow-x-auto px-4 max-md:pt-2 md:gap-5 md:pr-6 md:pl-3"
                                             style={{ overflowAnchor: 'none' }}
                                        >
                                             {viewColumns.map(({ column, parts }, idx) => (
                                                  <Draggable key={column.id} draggableId={column.id} index={idx}>
                                                       {(prov) => (
                                                            <div ref={prov.innerRef} {...prov.draggableProps} className={cn('min-h-0 flex-col max-md:w-full md:flex md:max-w-[460px] md:min-w-[272px] md:flex-1', column.id === phoneColumn ? 'flex' : 'hidden')}>
                                                                 <Column
                                                                      column={column}
                                                                      parts={parts}
                                                                      waiting={waiting}
                                                                      currentUserId={currentUser.id}
                                                                      onUpdateColumnTitle={handleUpdateColumnTitle}
                                                                      onRemoveColumn={handleRemoveColumn}
                                                                      onRemoveTask={onTaskRemoved}
                                                                      onOpenTaskDetail={handleOpenTaskDetail}
                                                                      onOpenAddTask={openAddTask}
                                                                      priorities={priorities}
                                                                      dragHandleProps={prov.dragHandleProps ?? undefined}
                                                                      onRegisterScrollRef={registerColumnScrollRef}
                                                                      onFilterByAssignee={handleFilterByAssignee}
                                                                      activeFilterAssigneeId={filterAssignee}
                                                                 />
                                                            </div>
                                                       )}
                                                  </Draggable>
                                             ))}
                                             {provider.placeholder}
                                             {viewColumns.length === 0 && (
                                                  <div className="flex flex-1 flex-col items-center justify-center gap-3 pb-20">
                                                       <p className="text-heading text-fg">Ta tablica nie ma jeszcze kolumn</p>
                                                       <Button variant="primary" onClick={openAddColumn}>{t('board.addColumn')}</Button>
                                                  </div>
                                             )}
                                        </div>
                                   )}
                              </Droppable>
                         </DragDropContext>
                    </>
               ) : (
                    <div className="min-h-0 flex-1 overflow-y-auto bg-bg-surface px-6 py-2 md:mr-3 md:mb-3 md:ml-3 md:rounded-lg">
                         <ListView columns={filteredColumns} waiting={waiting} onOpenTaskDetail={handleOpenTaskDetail} />
                    </div>
               )}

               <AddColumnPopup
                    isOpen={isPopupOpen}
                    onClose={closeAddColumn}
                    onAddColumn={onAddColumn}
                    newColumnTitle={newColumnTitle}
                    setNewColumnTitle={setNewColumnTitle}
                    isAddingColumn={isAddingColumn}
               />
               {addTaskColumnId && currentColumnId && currentUser && (
                    <Suspense
                         fallback={
                              <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex justify-center items-center z-50">
                                   <Loader text={t('board.loadingTask')} />
                              </div>
                         }
                    >
                         <SingleTaskView
                              key={`add-${addTaskColumnId}`}
                              mode="add"
                              columns={localColumns}
                              boardId={boardId}
                              columnId={currentColumnId}
                              onClose={handleCloseTaskView}
                              onTaskUpdate={handleCloseTaskView}
                              onTaskAdded={handleCloseTaskView}
                              currentUser={currentUser}
                              statuses={statuses}
                         />
                    </Suspense>
               )}
               <BoardNotesModal isOpen={notesOpen} onClose={handleCloseNotes} boardId={boardId} />
               <ApiTokensModal isOpen={apiTokensOpen} onClose={handleCloseApiTokens} boardId={boardId} isOwner={canManageApiTokens} />
          </div>
     );
}
