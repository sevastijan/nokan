'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import {
     useGetCurrentUserQuery,
     useGetMyBoardsQuery,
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
} from '@/app/store/apiSlice';
import Loader from '@/app/components/Loader';
import BoardModal from '@/app/components/Board/BoardModal';
import { BoardTemplate } from '@/app/types/globalTypes';
import { DashboardToolbar } from '@/app/components/Dashboard/DashboardToolbar';
import { BoardListItem } from '@/app/components/Dashboard/BoardListItem';
import { UserTaskList } from '@/app/components/Dashboard/UserTaskList';
import { Layers, Plus } from 'lucide-react';
import { Button, EmptyState, SegmentedControl } from '@/components/ui';
import { PageContainer, usePageHeader } from '@/components/layout';
import { DndContext, closestCenter, PointerSensor, useSensor, useSensors, DragEndEvent } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy, arrayMove } from '@dnd-kit/sortable';

/** Views: all boards and all tasks assigned to the user. */
type BoardsView = 'projects' | 'tasks';

/** "Tablice": every board of the user and the full list of their tasks. */
export default function BoardsPage() {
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

     const [view, setView] = useState<BoardsView>('projects');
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

     usePageHeader(
          {
               title: t('nav.boards'),
               titleAddon: (
                    <SegmentedControl<BoardsView>
                         aria-label="Widok tablic"
                         value={view}
                         onChange={setView}
                         options={[
                              { value: 'projects', label: 'Tablice' },
                              { value: 'tasks', label: 'Moje zadania' },
                         ]}
                    />
               ),
               primaryAction: (
                    <Button variant="primary" leadingIcon={<Plus />} onClick={openCreate} aria-label={t('dashboard.newProject')}>
                         {/* Icon only below `sm`: with the view switch the label pushed the top bar past 375px. */}
                         <span className="hidden sm:inline">{t('dashboard.newProject')}</span>
                    </Button>
               ),
          },
          [t, view, openCreate],
     );

     const dataLoading = loadingUser || loadingMyBoards;
     const hasActiveFilters = searchTerm || hasTasksOnly || hasMembersOnly || (sortBy !== 'newest' && sortBy !== 'custom');

     // Full-screen cover hides the Navbar immediately while data loads.
     // The inner <Loader> has a 150ms appear-delay; the outer div ensures
     // nothing else is visible during that gap.
     if (authStatus !== 'authenticated' || dataLoading) {
          return (
               <div className="flex-1">
                    <Loader text={t('common.loading')} />
               </div>
          );
     }

     const projectsList =
          filteredBoards.length > 0 ? (
               <DndContext sensors={dndSensors} collisionDetection={closestCenter} onDragEnd={handleBoardDragEnd}>
                    <SortableContext items={filteredBoards.map((b) => b.id)} strategy={verticalListSortingStrategy}>
                         <div className="flex flex-col overflow-hidden rounded-lg bg-bg-surface">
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
                    className="rounded-lg bg-bg-surface py-16"
               />
          );

     return (
          <>
               <PageContainer>
                    {view === 'projects' && (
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

                    {view === 'tasks' && <UserTaskList tasks={userTasks} isLoading={loadingUserTasks} onToggleComplete={handleToggleTaskComplete} />}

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
