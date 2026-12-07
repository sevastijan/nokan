'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
     useGetCurrentUserQuery,
     useGetMyBoardsQuery,
     useGetClientBoardsWithDetailsQuery,
     useAddBoardMutation,
     useUpdateBoardTitleMutation,
     useRemoveBoardMutation,
     useCreateBoardFromTemplateMutation,
     useGetUserTasksQuery,
     useUpdateTaskCompletionMutation,
     useGetFavoriteBoardsQuery,
     useToggleBoardFavoriteMutation,
     useGetBoardAvatarsQuery,
     useGetBoardOrderQuery,
     useSaveBoardOrderMutation,
     useGetDashboardOverviewQuery,
     useUpdateTaskMutation,
} from '@/app/store/apiSlice';
import Loader from '@/app/components/Loader';
import BoardModal from '@/app/components/Board/BoardModal';
import { BoardTemplate } from '@/app/types/globalTypes';
import { DashboardToolbar } from '@/app/components/Dashboard/DashboardToolbar';
import { BoardListItem } from '@/app/components/Dashboard/BoardListItem';
import { UserTaskList } from '@/app/components/Dashboard/UserTaskList';
import { ApprovalList } from '@/app/components/Dashboard/ApprovalList';
import { RejectTaskDialog } from '@/app/components/Dashboard/RejectTaskDialog';
import { TodayList } from '@/app/components/Dashboard/TodayList';
import { ProjectProgressList } from '@/app/components/Dashboard/ProjectProgressList';
import { RecentActivity } from '@/app/components/Dashboard/RecentActivity';
import type { DashboardTask } from '@/app/store/endpoints/dashboardEndpoints';
import { Layers, Plus, Send } from 'lucide-react';
import { Button, EmptyState, SegmentedControl, Stat } from '@/components/ui';
import { PageContainer, usePageHeader } from '@/components/layout';
import { findColumn, getAwaitingApproval, getPersonalStats, getProjectProgress, getRecentActivity, getTodayTasks } from '@/lib/dashboard';
import { DndContext, closestCenter, PointerSensor, useSensor, useSensors, DragEndEvent } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy, arrayMove } from '@dnd-kit/sortable';
import { taskPath } from '@/lib/task-url';
import { callRpc } from '@/app/store/rpcBaseQuery';

/** Dashboard views: the overview, the full projects list and the full personal task list. */
type DashboardView = 'overview' | 'projects' | 'tasks';

/**
 * Greeting by time of day.
 *
 * @param date - Current time.
 * @returns "Dzień dobry" or "Dobry wieczór".
 */
function greetingFor(date: Date): string {
     return date.getHours() >= 18 || date.getHours() < 4 ? 'Dobry wieczór' : 'Dzień dobry';
}

export default function DashboardPage() {
     const { t } = useTranslation();
     const { data: session, status: authStatus } = useSession();
     const router = useRouter();

     const { data: currentUser, isFetching: loadingUser } = useGetCurrentUserQuery(session!, {
          skip: authStatus !== 'authenticated',
     });

     const {
          data: myBoards = [],
          isFetching: loadingMyBoards,
          refetch: refetchBoards,
     } = useGetMyBoardsQuery(currentUser?.id || '', {
          skip: !currentUser?.id,
     });

     const userRole = currentUser?.role ?? null;
     const isClient = userRole === 'CLIENT';

     const { data: assignedBoards = [], isFetching: loadingAssignedBoards } = useGetClientBoardsWithDetailsQuery(currentUser?.id ?? '', {
          skip: !currentUser?.id || !isClient,
     });

     const { data: userTasks = [], isFetching: loadingUserTasks } = useGetUserTasksQuery(currentUser?.id || '', {
          skip: !currentUser?.id,
     });

     const { data: favoriteBoards = [] } = useGetFavoriteBoardsQuery(currentUser?.id || '', {
          skip: !currentUser?.id,
     });
     const [toggleFavorite] = useToggleBoardFavoriteMutation();
     const favoriteIds = useMemo(() => new Set(favoriteBoards.map((b) => b.id)), [favoriteBoards]);

     const boardIds = useMemo(() => myBoards.map((b) => b.id), [myBoards]);
     const { data: boardAvatars = {} } = useGetBoardAvatarsQuery(boardIds, { skip: boardIds.length === 0 });

     // Custom board order (persisted in database)
     const { data: savedOrder } = useGetBoardOrderQuery(currentUser?.id || '', { skip: !currentUser?.id });
     const [saveBoardOrder] = useSaveBoardOrderMutation();
     const [customOrder, setCustomOrder] = useState<string[] | null>(null);

     useEffect(() => {
          if (savedOrder && savedOrder.length > 0) {
               setCustomOrder(savedOrder);
               setSortBy('custom');
          }
     }, [savedOrder]);

     const saveOrder = useCallback((ids: string[]) => {
          setCustomOrder(ids);
          if (currentUser?.id) {
               saveBoardOrder({ userId: currentUser.id, boardIds: ids });
          }
     }, [currentUser?.id, saveBoardOrder]);

     const dndSensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

     const [updateTaskCompletion] = useUpdateTaskCompletionMutation();
     const [addBoard] = useAddBoardMutation();
     const [updateBoardTitle] = useUpdateBoardTitleMutation();
     const [removeBoard] = useRemoveBoardMutation();
     const [createBoardFromTemplate] = useCreateBoardFromTemplateMutation();

     const [view, setView] = useState<DashboardView>('overview');
     const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
     const [updateTask] = useUpdateTaskMutation();
     const [modalOpen, setModalOpen] = useState(false);
     const [modalMode, setModalMode] = useState<'create' | 'edit' | 'delete'>('create');
     const [selectedBoard, setSelectedBoard] = useState<string | null>(null);
     const [modalTitle, setModalTitle] = useState('');
     const [selectedTemplate, setSelectedTemplate] = useState<BoardTemplate | null>(null);
     const [templateRefreshTrigger, setTemplateRefreshTrigger] = useState(0);
     const [searchTerm, setSearchTerm] = useState('');
     const [hasTasksOnly, setHasTasksOnly] = useState(false);
     const [hasMembersOnly, setHasMembersOnly] = useState(false);
     const [sortBy, setSortBy] = useState<'name' | 'tasks' | 'members' | 'newest' | 'custom'>('newest');

     useEffect(() => {
          if (authStatus === 'unauthenticated') {
               router.push('/api/auth/signin');
          }
     }, [authStatus, router]);

     const openCreate = useCallback(() => {
          setModalMode('create');
          setSelectedBoard(null);
          setModalTitle('');
          setSelectedTemplate(null);
          setTemplateRefreshTrigger((prev) => prev + 1);
          setModalOpen(true);
     }, []);

     const openEdit = useCallback((boardId: string, boardTitle: string) => {
          setModalMode('edit');
          setSelectedBoard(boardId);
          setModalTitle(boardTitle);
          setModalOpen(true);
     }, []);

     const openDelete = useCallback((boardId: string) => {
          setModalMode('delete');
          setSelectedBoard(boardId);
          setModalOpen(true);
     }, []);

     const handleSave = useCallback(
          async (title: string, templateId?: string | null, memberIds?: string[]) => {
               if (!currentUser) return;

               try {
                    if (modalMode === 'create') {
                         if (templateId) {
                              await createBoardFromTemplate({
                                   title,
                                   templateId,
                                   user_id: currentUser.id,
                                   memberIds,
                              }).unwrap();
                         } else {
                              await addBoard({
                                   title,
                                   user_id: currentUser.id,
                                   memberIds,
                              }).unwrap();
                         }
                    } else if (modalMode === 'edit' && selectedBoard) {
                         await updateBoardTitle({
                              boardId: selectedBoard,
                              title,
                         }).unwrap();
                    }

                    await refetchBoards();
                    setModalOpen(false);
               } catch (error) {
                    console.error('Board operation failed:', error);
                    alert(modalMode === 'create' ? t('dashboard.failedToCreateProject') : t('dashboard.failedToUpdateProject'));
               }
          },
          [currentUser, modalMode, selectedBoard, createBoardFromTemplate, addBoard, updateBoardTitle, refetchBoards, t],
     );

     const handleDelete = useCallback(async () => {
          if (!selectedBoard) return;

          try {
               await removeBoard({ boardId: selectedBoard }).unwrap();
               await refetchBoards();
               setModalOpen(false);
          } catch (error) {
               console.error('Delete board failed:', error);
               alert(t('dashboard.failedToDeleteProject'));
          }
     }, [selectedBoard, removeBoard, refetchBoards, t]);

     const handleBoardClick = useCallback(
          (boardId: string) => {
               router.push(`/board/${boardId}`);
          },
          [router],
     );

     const handleToggleTaskComplete = useCallback(
          async (taskId: string, completed: boolean) => {
               try {
                    await updateTaskCompletion({ taskId, completed }).unwrap();
               } catch (error) {
                    console.error('Toggle task completion failed:', error);
               }
          },
          [updateTaskCompletion],
     );

     const filteredBoards = useMemo(() => {
          const filtered = myBoards.filter((board) => {
               const matchesSearch = !searchTerm || board.title.toLowerCase().includes(searchTerm.toLowerCase());
               const matchesTasks = !hasTasksOnly || (board._count?.tasks && board._count.tasks > 0);
               const matchesMembers = !hasMembersOnly || (board._count?.teamMembers && board._count.teamMembers > 0);

               return matchesSearch && matchesTasks && matchesMembers;
          });

          return [...filtered].sort((a, b) => {
               switch (sortBy) {
                    case 'custom':
                         if (customOrder) {
                              const ai = customOrder.indexOf(a.id);
                              const bi = customOrder.indexOf(b.id);
                              return (ai === -1 ? 9999 : ai) - (bi === -1 ? 9999 : bi);
                         }
                         return 0;
                    case 'name':
                         return (a.title || '').localeCompare(b.title || '', 'pl');
                    case 'tasks':
                         return (b._count?.tasks ?? 0) - (a._count?.tasks ?? 0);
                    case 'members':
                         return (b._count?.teamMembers ?? 0) - (a._count?.teamMembers ?? 0);
                    case 'newest':
                    default:
                         return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
               }
          });
     }, [myBoards, searchTerm, hasTasksOnly, hasMembersOnly, sortBy, customOrder]);

     const handleBoardDragEnd = useCallback((event: DragEndEvent) => {
          const { active, over } = event;
          if (!over || active.id === over.id) return;
          // Use current customOrder or derive from current filteredBoards
          const currentIds = customOrder ?? filteredBoards.map((b) => b.id);
          const oldIndex = currentIds.indexOf(active.id as string);
          const newIndex = currentIds.indexOf(over.id as string);
          if (oldIndex === -1 || newIndex === -1) return;
          const newIds = arrayMove(currentIds, oldIndex, newIndex);
          saveOrder(newIds);
          if (sortBy !== 'custom') setSortBy('custom');
     }, [customOrder, filteredBoards, saveOrder, sortBy]);

     const handleClearFilters = useCallback(() => {
          setHasTasksOnly(false);
          setHasMembersOnly(false);
          setSearchTerm('');
          setSortBy('newest');
     }, []);

     const { data: overview, refetch: refetchOverview } = useGetDashboardOverviewQuery(boardIds, { skip: boardIds.length === 0 });
     const overviewColumns = useMemo(() => overview?.columns ?? [], [overview]);
     const overviewTasks = useMemo(() => overview?.tasks ?? [], [overview]);
     const boardTitles = useMemo(() => Object.fromEntries(myBoards.map((b) => [b.id, b.title])), [myBoards]);
     const awaiting = useMemo(() => getAwaitingApproval(overviewColumns, overviewTasks), [overviewColumns, overviewTasks]);
     const projectProgress = useMemo(() => getProjectProgress(overviewColumns, overviewTasks), [overviewColumns, overviewTasks]);
     const recent = useMemo(() => getRecentActivity(overviewTasks, 8), [overviewTasks]);
     const todayTasks = useMemo(() => getTodayTasks(userTasks), [userTasks]);
     const personalStats = useMemo(() => getPersonalStats(userTasks), [userTasks]);
     const openTaskCount = useMemo(() => userTasks.filter((task) => !task.completed).length, [userTasks]);
     const topProjects = useMemo(() => {
          const ordered = customOrder ? [...myBoards].sort((a, b) => customOrder.indexOf(a.id) - customOrder.indexOf(b.id)) : myBoards;
          const favoritesFirst = [...ordered].sort((a, b) => Number(favoriteIds.has(b.id)) - Number(favoriteIds.has(a.id)));
          return favoritesFirst.slice(0, 6).map((b) => ({ id: b.id, title: b.title, avatarUrl: boardAvatars[b.id] || null }));
     }, [myBoards, customOrder, favoriteIds, boardAvatars]);

     /**
      * Accepts a task: marks it done and moves it to the board's done column when there is one.
      */
     const handleApprove = useCallback(
          async (task: DashboardTask) => {
               const doneColumn = findColumn(overviewColumns, task.board_id, 'done');
               setBusyTaskId(task.id);
               try {
                    await updateTask({ taskId: task.id, data: { completed: true, ...(doneColumn && { column_id: doneColumn.id }) }, userId: currentUser?.id }).unwrap();
                    toast.success(doneColumn ? `Zaakceptowano, przeniesiono do: ${doneColumn.title}` : 'Zaakceptowano');
                    refetchOverview();
               } catch {
                    toast.error('Nie udało się zaakceptować zadania');
               } finally {
                    setBusyTaskId(null);
               }
          },
          [overviewColumns, updateTask, currentUser?.id, refetchOverview],
     );

     /** Task whose rejection reason is being asked for. */
     const [rejecting, setRejecting] = useState<DashboardTask | null>(null);
     const rejectBackColumn = useMemo(
          () => (rejecting ? (findColumn(overviewColumns, rejecting.board_id, 'progress') ?? findColumn(overviewColumns, rejecting.board_id, 'queue')) : undefined),
          [rejecting, overviewColumns],
     );

     /**
      * Starts a rejection: asks for a reason, or opens the task when rejecting would change nothing.
      */
     const handleReject = useCallback(
          (task: DashboardTask) => {
               const backColumn = findColumn(overviewColumns, task.board_id, 'progress') ?? findColumn(overviewColumns, task.board_id, 'queue');
               if (!backColumn && !task.agent_output_url) {
                    router.push(taskPath(task.board_id, task.id));
                    return;
               }
               setRejecting(task);
          },
          [overviewColumns, router],
     );

     /**
      * Rejects the task on the server: back to the in-progress column (or the queue), result
      * withdrawn, reason saved as a rejection comment the agent picks up.
      */
     const confirmReject = useCallback(
          async (reason: string) => {
               if (!rejecting) return;
               setBusyTaskId(rejecting.id);
               try {
                    await callRpc('rejectTask', { taskId: rejecting.id, columnId: rejectBackColumn?.id ?? null, reason: reason || null });
                    toast.success(rejectBackColumn ? `Odrzucono, wróciło do: ${rejectBackColumn.title}` : 'Odrzucono');
                    setRejecting(null);
                    refetchOverview();
               } catch {
                    toast.error('Nie udało się odrzucić zadania');
               } finally {
                    setBusyTaskId(null);
               }
          },
          [rejecting, rejectBackColumn, refetchOverview],
     );

     usePageHeader(
          {
               title: t('nav.dashboard'),
               titleAddon: isClient ? undefined : (
                    <SegmentedControl<DashboardView>
                         aria-label="Widok pulpitu"
                         value={view}
                         onChange={setView}
                         options={[
                              { value: 'overview', label: 'Przegląd' },
                              { value: 'projects', label: 'Projekty' },
                              { value: 'tasks', label: 'Zadania' },
                         ]}
                    />
               ),
               primaryAction: isClient ? undefined : (
                    <Button variant="primary" leadingIcon={<Plus />} onClick={openCreate} aria-label={t('dashboard.newProject')}>
                         {/* Icon only below `sm`: with the view switch the label pushed the top bar past 375px. */}
                         <span className="hidden sm:inline">{t('dashboard.newProject')}</span>
                    </Button>
               ),
          },
          [t, view, isClient, openCreate],
     );

     const dataLoading = loadingUser || loadingMyBoards || loadingAssignedBoards;
     const hasAssignedBoards = isClient && assignedBoards.length > 0;
     const hasActiveFilters = searchTerm || hasTasksOnly || hasMembersOnly || (sortBy !== 'newest' && sortBy !== 'custom');

     // Full-screen cover hides the Navbar immediately while data loads.
     // The inner <Loader> has a 150ms appear-delay; the outer div ensures
     // nothing else is visible during that gap.
     if (authStatus !== 'authenticated' || dataLoading) {
          return (
               <div className="fixed inset-0 z-50 bg-bg-app">
                    <Loader text={t('common.loading')} />
               </div>
          );
     }

     const firstName = (currentUser?.custom_name || currentUser?.name || '').split(' ')[0];
     const now = new Date();
     const dateLine = now.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' });

     const projectsList =
          filteredBoards.length > 0 ? (
               <DndContext sensors={dndSensors} collisionDetection={closestCenter} onDragEnd={handleBoardDragEnd}>
                    <SortableContext items={filteredBoards.map((b) => b.id)} strategy={verticalListSortingStrategy}>
                         <div className="flex flex-col overflow-hidden rounded-lg border border-border-subtle bg-bg-surface">
                              {filteredBoards.map((board) => (
                                   <BoardListItem
                                        key={board.id}
                                        board={board}
                                        avatarUrl={boardAvatars[board.id] || null}
                                        isFavorite={favoriteIds.has(board.id)}
                                        sortable
                                        onToggleFavorite={() => currentUser?.id && toggleFavorite({ boardId: board.id, userId: currentUser.id })}
                                        onEdit={() => openEdit(board.id, board.title)}
                                        onDelete={() => openDelete(board.id)}
                                        onBoardClick={() => handleBoardClick(board.id)}
                                   />
                              ))}
                         </div>
                    </SortableContext>
               </DndContext>
          ) : (
               <EmptyState
                    icon={<Layers />}
                    title={hasActiveFilters ? t('dashboard.noProjectsFound') : t('dashboard.noProjects')}
                    description={hasActiveFilters ? t('dashboard.tryChangingSearch') : t('dashboard.startCreatingProject')}
                    action={
                         hasActiveFilters ? (
                              <Button onClick={handleClearFilters}>{t('common.clearFilters')}</Button>
                         ) : (
                              <Button variant="primary" leadingIcon={<Plus />} onClick={openCreate}>
                                   {t('dashboard.createFirstProject')}
                              </Button>
                         )
                    }
                    className="rounded-lg border border-border-subtle bg-bg-surface py-16"
               />
          );

     return (
          <>
               <PageContainer>
                    {view === 'overview' && !isClient && (
                         <div className="flex flex-col gap-6">
                              <div>
                                   <h2 className="text-title font-semibold text-fg">
                                        {greetingFor(now)}
                                        {firstName ? `, ${firstName}` : ''}
                                   </h2>
                                   <p className="mt-1 text-body text-fg-muted first-letter:uppercase">
                                        {dateLine} · {todayTasks.length === 0 ? 'nic na dziś' : `${personalStats.dueToday + personalStats.overdue} ${t('dashboard.task', { count: personalStats.dueToday + personalStats.overdue })} na dziś`}
                                   </p>
                              </div>

                              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                                   <Stat label="Na dziś" value={personalStats.dueToday} />
                                   <Stat label="Po terminie" value={personalStats.overdue} delta={personalStats.overdue > 0 ? 'do nadrobienia' : undefined} trend="bad" />
                                   <Stat label="Do akceptacji" value={awaiting.length} />
                                   <Stat label="Zrobione w 7 dni" value={personalStats.doneThisWeek} />
                              </div>

                              <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
                                   <div className="flex min-w-0 flex-col gap-6">
                                        <ApprovalList tasks={awaiting.slice(0, 8)} boardTitles={boardTitles} busyTaskId={busyTaskId} onApprove={handleApprove} onReject={handleReject} />
                                        <RejectTaskDialog
                                             taskTitle={rejecting ? rejecting.title || '' : null}
                                             backColumnTitle={rejectBackColumn?.title}
                                             busy={busyTaskId !== null && busyTaskId === rejecting?.id}
                                             onCancel={() => setRejecting(null)}
                                             onConfirm={confirmReject}
                                        />
                                        <TodayList tasks={todayTasks} openCount={openTaskCount} onToggleComplete={handleToggleTaskComplete} onShowAll={() => setView('tasks')} />
                                   </div>
                                   <div className="flex min-w-0 flex-col gap-6">
                                        {myBoards.length > 0 ? (
                                             <ProjectProgressList projects={topProjects} progress={projectProgress} totalCount={myBoards.length} onShowAll={() => setView('projects')} />
                                        ) : (
                                             projectsList
                                        )}
                                        <RecentActivity tasks={recent} boardTitles={boardTitles} />
                                   </div>
                              </div>
                         </div>
                    )}

                    {view === 'projects' && !isClient && (
                         <div className="flex flex-col gap-4">
                              <DashboardToolbar
                                   searchTerm={searchTerm}
                                   onSearchChange={setSearchTerm}
                                   hasTasksOnly={hasTasksOnly}
                                   setHasTasksOnly={setHasTasksOnly}
                                   hasMembersOnly={hasMembersOnly}
                                   setHasMembersOnly={setHasMembersOnly}
                                   sortBy={sortBy}
                                   setSortBy={setSortBy}
                                   onClearFilters={handleClearFilters}
                              />
                              {projectsList}
                         </div>
                    )}

                    {view === 'tasks' && !isClient && <UserTaskList tasks={userTasks} isLoading={loadingUserTasks} onToggleComplete={handleToggleTaskComplete} />}

                    {isClient && (
                         <section className="flex flex-col gap-4">
                              <div className="flex flex-wrap items-center gap-3">
                                   <div className="flex-1">
                                        <h2 className="text-heading font-semibold text-fg">{t('dashboard.assignedProjects')}</h2>
                                        <p className="text-body text-fg-muted">{t('dashboard.projectsSharedByAdmin')}</p>
                                   </div>
                                   <Button onClick={() => router.push('/submissions')}>{t('dashboard.checkSubmissions')}</Button>
                              </div>
                              {hasAssignedBoards ? (
                                   <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                        {assignedBoards.map((board) => (
                                             <div key={board.id} className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-bg-surface p-4">
                                                  <h3 className="line-clamp-2 text-body font-medium text-fg">{board.title}</h3>
                                                  <p className="text-small text-fg-muted">
                                                       {board._count.tasks} {t('dashboard.task', { count: board._count.tasks })}
                                                  </p>
                                                  <Button
                                                       variant="primary"
                                                       leadingIcon={<Send />}
                                                       onClick={() => router.push(`/submit?boardId=${board.id}`)}
                                                       aria-label={`${t('dashboard.addSubmission')} - ${board.title}`}
                                                  >
                                                       {t('dashboard.addSubmission')}
                                                  </Button>
                                             </div>
                                        ))}
                                   </div>
                              ) : (
                                   <EmptyState icon={<Layers />} title={t('dashboard.noProjects')} className="rounded-lg border border-border-subtle bg-bg-surface py-16" />
                              )}
                         </section>
                    )}
               </PageContainer>

               <BoardModal
                    isOpen={modalOpen}
                    mode={modalMode}
                    initialTitle={modalMode === 'edit' ? modalTitle : ''}
                    boardId={modalMode !== 'create' ? selectedBoard! : undefined}
                    onClose={() => setModalOpen(false)}
                    onSave={handleSave}
                    onDelete={modalMode === 'delete' ? handleDelete : undefined}
                    selectedTemplate={modalMode === 'create' ? selectedTemplate! : undefined}
                    onTemplateSelect={modalMode === 'create' ? setSelectedTemplate : undefined}
                    templateRefreshTrigger={templateRefreshTrigger}
                    currentUserId={currentUser?.id}
               />
          </>
     );
}
