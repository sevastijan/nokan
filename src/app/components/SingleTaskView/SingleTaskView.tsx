'use client';

import { useEffect, useRef, useState, useCallback, useMemo, Suspense } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { Layers, X } from 'lucide-react';
import { IconButton } from '@/components/ui';

import { useCurrentUser } from '@/app/hooks/useCurrentUser';
import { extractMentionedUserIds } from '@/app/lib/mentionUtils';
import { useAddNotificationMutation } from '@/app/store/apiSlice';
import { triggerEmailNotification } from '@/app/lib/email/triggerNotification';
import { useTaskManagement } from './hooks/useTaskManagement';
import { useTaskAssignees } from './hooks/useTaskAssignees';
import { useAutosave } from './hooks/useAutosave';
import { useTaskForm } from './hooks/useTaskForm';
import { useAttachmentUpload } from './hooks/useAttachmentUpload';
import { useOutsideClick } from '@/app/hooks/useOutsideClick';
import { taskPath } from '@/lib/task-url';
import { useTaskImages } from '@/app/hooks/useTaskImages';
import ImagePreviewModal from './ImagePreviewModal';
import ActionFooter from './ActionFooter';
import { cn } from '@/lib/utils';
import { AgentContext, AgentGoal, AgentProperties } from './AgentBriefSection';
import { GrowingTextarea } from '@/components/ui/growing-text';
import CompletionCriteria from './CompletionCriteria';
import RecurringTaskModal from './RecurringTaskModal';
import { TaskPropertyChips, type TaskProperty } from './TaskPropertyChips';
import { ApprovalSummaryView } from '@/app/components/Today/ApprovalSummaryView';
import { formatHours, taskDue } from '@/lib/board-view';
import TaskMetadataSidebar from './TaskMetadataSidebar';
import TaskDescription from './TaskDescription/TaskDescription';
import TaskAttachmentsSection from './TaskAttachmentsSection';
import TaskHeader, { type SaveState } from './TaskHeader';
import { UnsavedChangesModal } from './UnsavedChangesModal';
import TaskVariantSelector from './TaskVariantSelector';
import BugFields from './BugFields';
import SubtaskList from './SubtaskList';
import Lightbox from '@/app/components/Lightbox/Lightbox';
import { SingleTaskViewProps, Column, TaskType, User, AgentBrief } from '@/app/types/globalTypes';
import ActivityFeed from './ActivityFeed';
import TaskViewSkeleton from './TaskViewSkeleton';
import { useGetSubtasksQuery, useUpdateTaskTypeMutation } from '@/app/store/apiSlice';

const SingleTaskView = ({
     taskId,
     mode,
     columnId,
     boardId,
     onClose,
     onTaskUpdate,
     onTaskAdded,
     currentUser: propCurrentUser,
     initialStartDate,
     columns,
     statuses: propStatuses,
     onOpenTask,
     variant = 'modal',
     waiting = false,
     footer,
}: SingleTaskViewProps & { columns: Column[] }) => {
     const isPage = variant === 'page';
     const { t } = useTranslation();
     const { currentUser } = useCurrentUser();
     const user = propCurrentUser || currentUser!;

     const overlayRef = useRef<HTMLDivElement>(null);
     const modalRef = useRef<HTMLDivElement>(null);
     const titleInputRef = useRef<HTMLTextAreaElement>(null);
     const appliedInitialDate = useRef(false);
     const isInitialMount = useRef(true);

     const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
     const [showUnsavedConfirm, setShowUnsavedConfirm] = useState(false);
     const [showRecurringModal, setShowRecurringModal] = useState(false);
     const [openedSubtaskId, setOpenedSubtaskId] = useState<string | null>(null);
     const [isVisible, setIsVisible] = useState(true);
     const [variantChosen, setVariantChosen] = useState(true);
     const [showProperties, setShowProperties] = useState(false);
     const [bugFieldsError, setBugFieldsError] = useState(false);

     const {
          task,
          saving,
          hasUnsavedChanges,
          isNewTask,
          updateTask,
          saveNewTask,
          saveExistingTask,
          deleteTask,
          fetchTaskData,
          teamMembers,
          updateTaskMutation,
          currentTaskId,
          uploadAttachmentMutation,
          uploadAttachment,
          autoSaveTask,
          boardData,
     } = useTaskManagement({
          taskId,
          mode,
          columnId,
          boardId: boardId!,
          currentUser: user,
          initialStartDate,
          onTaskUpdate,
          onTaskAdded,
          onClose,
          propStatuses,
     });

     const availableUsers = useMemo((): User[] => {
          const users = [...teamMembers];
          // Always include current user so they can assign themselves
          if (user && !users.some((m) => m.id === user.id)) {
               users.push(user);
          }
          // Include existing task collaborators (e.g. users who left the team)
          if (task?.collaborators) {
               for (const collab of task.collaborators) {
                    if (!users.some((u) => u.id === collab.id)) {
                         users.push(collab);
                    }
               }
          }
          return users;
     }, [teamMembers, user, task?.collaborators]);

     const { formData, updateField, syncWithTask } = useTaskForm({
          initialColumnId: columnId,
     });

     const { localFilePreviews, addFiles, removeFile, uploadAllAttachments, cleanupPreviews } = useAttachmentUpload({
          uploadAttachmentMutation,
          onTaskUpdate: fetchTaskData,
          userId: user?.id,
     });

     const { handleAssigneesChange } = useTaskAssignees({
          isNewTask,
          currentTaskId,
          boardId: boardId!,
          currentUserId: user?.id,
          currentUserName: user?.name,
          taskTitle: task?.title ?? undefined,
          fetchTaskData,
          updateTask,
          teamMembers: availableUsers,
          selectedAssignees: formData.selectedAssignees,
          setSelectedAssignees: (assignees) => updateField('selectedAssignees', assignees),
     });

     const { isAutoSaving, lastSavedAt, failed: autoSaveFailed, flush: flushAutosave } = useAutosave({
          callback: autoSaveTask,
          revision: task,
          shouldSave: hasUnsavedChanges && !isNewTask && !showRecurringModal,
     });

     const saveState: SaveState = saving || isAutoSaving ? 'saving' : autoSaveFailed ? 'error' : hasUnsavedChanges ? 'pending' : lastSavedAt ? 'saved' : 'idle';

     const [addNotification] = useAddNotificationMutation();
     const notifiedDescMentions = useRef(new Set<string>());

     const taskType: TaskType = task?.type || 'task';
     const isStory = taskType === 'story';
     const isBug = taskType === 'bug';
     const [updateTaskType] = useUpdateTaskTypeMutation();

     const { data: subtasks = [], refetch: refetchSubtasks } = useGetSubtasksQuery({ storyId: task?.id || '' }, { skip: !task?.id || !isStory });


     const canChangeType = useMemo(() => {
          if (!isStory) return true;
          return subtasks.length === 0;
     }, [isStory, subtasks.length]);

     const {
          images: descriptionImages,
          lightboxOpen: descriptionLightboxOpen,
          currentImageIndex: descriptionImageIndex,
          handleImageClick: handleDescriptionImageClick,
          handleClose: handleDescriptionLightboxClose,
          handleNavigate: handleDescriptionImageNavigate,
     } = useTaskImages(formData.tempDescription);

     const lightboxOpenRef = useRef(false);
     lightboxOpenRef.current = descriptionLightboxOpen;

     const animateOut = useCallback(() => {
          setIsVisible(false);
     }, []);

     /** Closes the view; pending edits of an existing task are saved first (no confirm unless saving fails). */
     const requestClose = useCallback(async () => {
          if (hasUnsavedChanges && !isNewTask) {
               const saved = await flushAutosave();
               if (!saved) {
                    setShowUnsavedConfirm(true);
                    return;
               }
          }
          animateOut();
     }, [hasUnsavedChanges, isNewTask, animateOut, flushAutosave]);

     /** Saves at once when focus leaves the field being edited (moving inside one field, e.g. to its toolbar, does not count). */
     const handleFieldBlur = useCallback(
          (e: React.FocusEvent<HTMLElement>) => {
               const field = (e.target as HTMLElement).closest('[data-autosave-field]') ?? e.target;
               if (e.relatedTarget instanceof Node && field.contains(e.relatedTarget)) return;
               void flushAutosave();
          },
          [flushAutosave],
     );

     // Switching to another tab or app (also the first step of closing the tab) saves what is pending
     useEffect(() => {
          const onVisibility = () => {
               if (document.visibilityState === 'hidden') void flushAutosave();
          };
          document.addEventListener('visibilitychange', onVisibility);
          return () => document.removeEventListener('visibilitychange', onVisibility);
     }, [flushAutosave]);

     // Leaving a task page through the sidebar or the browser's back button skips requestClose,
     // so pending edits are saved when the page goes away
     const pendingSaveRef = useRef<(() => void) | null>(null);
     pendingSaveRef.current = hasUnsavedChanges && !isNewTask ? () => void autoSaveTask() : null;
     useEffect(() => {
          if (!isPage) return;
          return () => pendingSaveRef.current?.();
     }, [isPage]);

     const handleAgentBriefChange = useCallback((changes: Partial<AgentBrief>) => updateTask(changes), [updateTask]);

     const handleCriteriaChange = useCallback((value: string | null) => updateTask({ definition_of_done: value }), [updateTask]);

     const confirmExit = useCallback(() => {
          setShowUnsavedConfirm(false);
          animateOut();
     }, [animateOut]);

     const saveAndExit = useCallback(async () => {
          setShowUnsavedConfirm(false);
          const success = await saveExistingTask();
          if (success) {
               toast.success(t('task.savedAndClosed'));
               animateOut();
          }
     }, [saveExistingTask, animateOut]);

     const handlePriorityChange = useCallback(
          (priorityId: string | null) => {
               updateTask({ priority: priorityId });
          },
          [updateTask],
     );

     const handleColumnChange = useCallback(
          (newColId: string) => {
               updateField('localColumnId', newColId);
               // Sync status with column — find status matching column title
               const column = columns.find((c) => c.id === newColId);
               const matchingStatus = column && task?.statuses ? task.statuses.find((s) => s.label.toLowerCase() === column.title?.toLowerCase()) : null;
               updateTask({
                    column_id: newColId,
                    ...(matchingStatus && { status_id: matchingStatus.id }),
               });
          },
          [updateTask, updateField, columns, task?.statuses],
     );

     const handleDateChange = useCallback(
          (type: 'start' | 'end', value: string) => {
               if (type === 'start') {
                    updateField('startDate', value);
                    updateTask({ start_date: value });
                    if (formData.endDate && value && formData.endDate < value) {
                         updateField('endDate', '');
                         updateTask({ end_date: null });
                    }
               } else {
                    updateField('endDate', value);
                    updateTask({ end_date: value });
               }
          },
          [updateTask, updateField, formData.endDate],
     );

     const handleSave = useCallback(async () => {
          if (!formData.tempTitle.trim()) {
               toast.error(t('task.titleRequired'));
               return;
          }
          if (isNewTask && !formData.localColumnId) {
               toast.error(t('task.columnRequired'));
               return;
          }
          if (taskType === 'bug') {
               const url = formData.bugUrl.trim();
               if (!url) {
                    toast.error(t('task.bugLinkRequired'));
                    setBugFieldsError(true);
                    return;
               }
               setBugFieldsError(false);
          }

          const result = isNewTask ? await saveNewTask() : await saveExistingTask();
          if (!result) return;

          const newTaskId = typeof result === 'string' ? result : currentTaskId;
          if (isNewTask && localFilePreviews.length > 0 && newTaskId) {
               const { errors } = await uploadAllAttachments(localFilePreviews, newTaskId);
               toast.success(errors > 0 ? t('task.createdWithErrors', { count: errors }) : t('task.createdWithAttachments'));
          } else {
               toast.success(isNewTask ? t('task.created') : t('task.updated'));
          }

          animateOut();
     }, [formData.tempTitle, formData.localColumnId, formData.bugUrl, isNewTask, task?.type, saveNewTask, saveExistingTask, localFilePreviews, currentTaskId, uploadAllAttachments, animateOut]);

     const handleDelete = useCallback(async () => {
          try {
               await deleteTask();
               animateOut();
          } catch {
               toast.error(t('task.deleteFailed'));
          }
     }, [deleteTask, animateOut]);

     const handleCopyLink = useCallback(() => {
          if (!task?.id || !boardId) return;

          const url = `${window.location.origin}${taskPath(boardId, task.key || task.id)}`;

          navigator.clipboard
               .writeText(url)
               .then(() => toast.success(t('task.linkCopied')))
               .catch(() => toast.error(t('task.linkCopyFailed')));
     }, [task?.id, task?.key, boardId]);

     const handleTypeChange = useCallback(
          async (newType: TaskType) => {
               if (!task?.id) {
                    updateTask({ type: newType });
                    return;
               }

               try {
                    await updateTaskType({ taskId: task.id, type: newType, userId: user?.id }).unwrap();
                    fetchTaskData();
                    toast.success(newType === 'story' ? t('task.changedToStory') : t('task.changedToTask'));
               } catch (error) {
                    const err = error as Error;
                    toast.error(err.message || t('task.typeFailed'));
               }
          },
          [task?.id, updateTaskType, fetchTaskData, updateTask],
     );

     const handleVariantChange = useCallback(
          (newType: TaskType) => {
               updateTask({ type: newType });
               if (newType === 'bug') {
                    updateTask({ user_id: null, assignee: null });
               }
               setVariantChosen(true);
          },
          [updateTask],
     );

     const handleBugUrlChange = useCallback(
          (value: string) => {
               updateField('bugUrl', value);
               updateTask({ bug_url: value });
          },
          [updateField, updateTask],
     );

     const handleBugScenarioChange = useCallback(
          (value: string) => {
               updateField('bugScenario', value);
               updateTask({ bug_scenario: value });
          },
          [updateField, updateTask],
     );

     const handleTitleChange = useCallback(
          (e: React.ChangeEvent<HTMLTextAreaElement>) => {
               // The field wraps long titles, but a title stays one line of text
               const value = e.target.value.replace(/\s*\n\s*/g, ' ');
               updateField('tempTitle', value);
               updateTask({ title: value });
          },
          [updateField, updateTask],
     );

     const handleTitleKeyDown = useCallback(
          (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
               if (e.key !== 'Enter' || e.metaKey || e.ctrlKey) return;
               e.preventDefault();
               if (formData.tempTitle.trim()) e.currentTarget.blur();
          },
          [formData.tempTitle],
     );

     const handleDescriptionChange = useCallback(
          (value: string) => {
               updateField('tempDescription', value);
               updateTask({ description: value });

               // Detect new @mentions in description
               const mentionedIds = extractMentionedUserIds(value, teamMembers);
               const currentUserName = user?.custom_name || user?.name || t('common.unknown');
               const title = task?.title || formData.tempTitle || 'zadanie';

               for (const mentionedId of mentionedIds) {
                    if (mentionedId === user?.id) continue;
                    if (notifiedDescMentions.current.has(mentionedId)) continue;

                    notifiedDescMentions.current.add(mentionedId);

                    addNotification({
                         user_id: mentionedId,
                         type: 'mention',
                         task_id: task?.id,
                         board_id: boardId,
                         message: t('task.mentionInDescription', { name: currentUserName, title }),
                    });

                    if (boardId) {
                         triggerEmailNotification({
                              type: 'mention',
                              taskId: task?.id || '',
                              taskTitle: title,
                              boardId,
                              boardName: boardData?.title,
                              recipientId: mentionedId,
                              metadata: { mentionerName: currentUserName },
                         });
                    }
               }
          },
          [updateField, updateTask, teamMembers, user, task, formData.tempTitle, boardId, boardData, addNotification],
     );

     const hasIncompleteSubtasks = useMemo(() => {
          if (!isStory) return false;
          if (subtasks.length === 0) return false;
          return subtasks.some((s) => !s.completed);
     }, [isStory, subtasks]);

     const incompleteSubtaskCount = useMemo(() => {
          if (!isStory) return 0;
          return subtasks.filter((s) => !s.completed).length;
     }, [isStory, subtasks]);

     const handleCompletionToggle = useCallback(
          (completed: boolean) => {
               if (completed && hasIncompleteSubtasks) {
                    toast.error(t('task.cannotCompleteStory', { count: incompleteSubtaskCount }));
                    return;
               }
               updateTask({ completed });
          },
          [updateTask, hasIncompleteSubtasks, incompleteSubtaskCount],
     );

     useEffect(() => {
          if (task) syncWithTask(task, columnId);
     }, [task, columnId, syncWithTask]);

     useEffect(() => {
          if (!isNewTask) return;

          if (columnId) {
               updateField('localColumnId', columnId);
               updateTask({ column_id: columnId });
          } else if (!formData.localColumnId && columns.length > 0) {
               const defaultCol = columns[0].id;
               updateField('localColumnId', defaultCol);
               updateTask({ column_id: defaultCol });
          }

          if (initialStartDate && !appliedInitialDate.current) {
               updateField('startDate', initialStartDate);
               updateTask({ start_date: initialStartDate });
               appliedInitialDate.current = true;
          }
     }, [isNewTask, columnId, initialStartDate, formData.localColumnId, columns, updateTask, updateField]);

     useEffect(() => {
          if (isNewTask && variantChosen && titleInputRef.current && isInitialMount.current) {
               titleInputRef.current.focus({ preventScroll: true });
               isInitialMount.current = false;
          }
     }, [isNewTask, variantChosen]);

     // A modal freezes the page behind it; a task page has nothing behind it
     useEffect(() => {
          if (isPage) return;
          const scrollY = window.scrollY;
          const body = document.body;
          body.style.position = 'fixed';
          body.style.top = `-${scrollY}px`;
          body.style.left = '0';
          body.style.right = '0';
          body.style.overflow = 'hidden';
          return () => {
               body.style.position = '';
               body.style.top = '';
               body.style.left = '';
               body.style.right = '';
               body.style.overflow = '';
               window.scrollTo(0, scrollY);
          };
     }, [isPage]);

     useEffect(() => cleanupPreviews, [cleanupPreviews]);

     useEffect(() => {
          if (openedSubtaskId) return;

          const onKeyDown = (e: KeyboardEvent) => {
               if (e.key === 'Escape') {
                    // Menus and dialogs opened from the task view handle their own Escape
                    if ((e.target as HTMLElement | null)?.closest?.('[data-headlessui-portal], #headlessui-portal-root')) return;
                    e.stopPropagation();
                    if (lightboxOpenRef.current) {
                         handleDescriptionLightboxClose();
                    } else {
                         requestClose();
                    }
               }
          };
          document.addEventListener('keydown', onKeyDown, { capture: true });
          return () => document.removeEventListener('keydown', onKeyDown, { capture: true });
     }, [requestClose, openedSubtaskId, handleDescriptionLightboxClose]);

     useOutsideClick([modalRef], requestClose, !openedSubtaskId && !isPage);

     const isLoaded = Boolean(task) || isNewTask;

     // Ctrl/Cmd+Enter creates a new task from anywhere in the form
     useEffect(() => {
          if (!isNewTask || !variantChosen) return;
          const onKeyDown = (e: KeyboardEvent) => {
               if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    handleSave();
               }
          };
          document.addEventListener('keydown', onKeyDown);
          return () => document.removeEventListener('keydown', onKeyDown);
     }, [isNewTask, variantChosen, handleSave]);

     const agentBrief: AgentBrief | null = task
          ? {
                 agent_track: task.agent_track,
                 agent_autonomy: task.agent_autonomy,
                 agent_goal: task.agent_goal,
                 agent_context: task.agent_context,
                 definition_of_done: task.definition_of_done,
                 estimate_hours: task.estimate_hours,
                 agent_output_url: task.agent_output_url,
            }
          : null;

     // Goal and context matter only where an agent takes part, or where someone already wrote them
     const hasAgent = !!agentBrief && (!!agentBrief.agent_goal || !!agentBrief.agent_context || (!!agentBrief.agent_autonomy && agentBrief.agent_autonomy !== 'human'));
     const due = task ? taskDue({ end_date: formData.endDate || undefined, due_date: task.due_date ?? undefined, completed: task.completed ?? false }) : null;
     const properties: TaskProperty[] = [
          { label: 'Stan', value: waiting ? 'Do akceptacji' : (columns.find((c) => c.id === formData.localColumnId)?.title ?? 'brak') },
          { label: 'Kto', value: (task?.collaborators ?? []).map((person) => person.custom_name || person.name || person.email).join(', ') || (task?.agent_autonomy && task.agent_autonomy !== 'human' ? 'Agent' : 'nikt') },
          { label: 'Termin', value: due?.label ?? 'brak', late: due?.late },
          { label: 'Czas', value: formatHours(task?.estimate_hours) || 'brak' },
     ];

     const sidebar =
          !isNewTask && task ? (
               <TaskMetadataSidebar
                    task={{
                         creator: task.creator ?? null,
                         created_at: task.created_at ?? null,
                         updated_at: task.updated_at ?? null,
                         start_date: task.start_date ?? null,
                         end_date: task.end_date ?? null,
                         is_recurring: task.is_recurring ?? false,
                         recurrence_interval: task.recurrence_interval ?? null,
                         recurrence_type: task.recurrence_type ?? null,
                         collaborators: task.collaborators ?? null,
                         type: task.type,
                         parent_id: task.parent_id,
                    }}
                    columns={columns}
                    selectedAssignees={task.collaborators ?? []}
                    localColumnId={formData.localColumnId}
                    onRecurringModalOpen={() => setShowRecurringModal(true)}
                    onOpenTask={onOpenTask}
                    availableUsers={availableUsers}
                    formAssignees={formData.selectedAssignees}
                    onAssigneesChange={handleAssigneesChange}
                    selectedPriority={task.priority ?? null}
                    onPriorityChange={handlePriorityChange}
                    onColumnChange={handleColumnChange}
                    startDate={formData.startDate}
                    endDate={formData.endDate || task.due_date?.slice(0, 10)}
                    onDateChange={handleDateChange}
                    completed={task.completed || false}
                    onCompletionToggle={handleCompletionToggle}
               >
                    {agentBrief && <AgentProperties brief={agentBrief} onChange={handleAgentBriefChange} />}
               </TaskMetadataSidebar>
          ) : null;

     return (
          <AnimatePresence onExitComplete={onClose}>
               {isVisible && (
               <motion.div
                    ref={overlayRef}
                    className={isPage ? 'flex min-h-0 flex-1 flex-col' : 'fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-0 md:p-6'}
                    onClick={(e) => {
                         if (!isPage && e.target === overlayRef.current && !openedSubtaskId) {
                              requestClose();
                         }
                    }}
                    initial={false}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
               >
                    <motion.div
                         ref={modalRef}
                         role={isPage ? undefined : 'dialog'}
                         aria-modal={isPage ? undefined : true}
                         aria-label={isPage ? undefined : formData.tempTitle || t('task.newTask', 'Nowe zadanie')}
                         className={
                              isPage
                                   ? 'flex min-h-0 w-full flex-1 flex-col overflow-hidden bg-bg-surface'
                                   : `flex h-dvh w-full flex-col overflow-hidden bg-bg-surface shadow-overlay md:h-auto md:max-h-[92vh] md:rounded-lg md:border md:border-border ${
                                          isNewTask && !variantChosen ? 'max-w-sm sm:max-w-2xl' : isNewTask ? 'md:max-w-2xl' : 'md:max-w-[820px]'
                                     }`
                         }
                         initial={{ opacity: 0, y: 8 }}
                         animate={{ opacity: 1, y: 0 }}
                         exit={{ opacity: 0, y: 8 }}
                         transition={{ duration: 0.15, ease: 'easeOut' }}
                    >
                    {!isLoaded ? (
                         <TaskViewSkeleton />
                    ) : isNewTask && !variantChosen ? (
                         /* Step 1: variant picker */
                         <div className="relative flex flex-col items-center p-6 sm:p-10">
                              <IconButton aria-label={t('common.close')} icon={<X />} onClick={requestClose} className="absolute top-3 right-3" />
                              <h2 className="mb-1 text-heading font-semibold text-fg">{t('task.chooseType')}</h2>
                              <p className="mb-8 text-body text-fg-muted">{t('task.chooseTypeSubtitle')}</p>
                              <div className="w-full max-w-xl">
                                   <TaskVariantSelector selectedType={taskType} onChange={handleVariantChange} large />
                              </div>
                         </div>
                    ) : (
                    <div className="flex flex-1 flex-col overflow-hidden">
                         <TaskHeader
                              isNewTask={isNewTask}
                              taskId={task?.id}
                              taskKey={task?.key}
                              boardId={boardId}
                              boardTitle={boardData?.title}
                              title={formData.tempTitle}
                              saveState={saveState}
                              onCopyLink={handleCopyLink}
                              onClose={requestClose}
                              onBack={isPage ? requestClose : undefined}
                              boardHref={isPage && boardId ? `/board/${boardId}` : undefined}
                              onDelete={isNewTask ? undefined : handleDelete}
                              taskType={taskType}
                              onTypeChange={!isNewTask && !task?.parent_id ? handleTypeChange : undefined}
                              canChangeType={canChangeType}
                              isSubtask={!!task?.parent_id}
                         />

                         <div className="@container/card relative flex min-h-0 flex-1 flex-col overflow-y-auto">
                              {/* Title and text on the left; the properties beside them where the sheet is wide enough */}
                              <div
                                   onBlur={handleFieldBlur}
                                   className={cn('w-full min-w-0 px-5 pt-1 pb-8 text-fg md:px-8 md:pt-2', sidebar ? 'grid grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr] gap-x-12 gap-y-6 @[860px]/card:grid-cols-[minmax(0,720px)_290px]' : 'flex max-w-[820px] flex-col gap-6')}
                              >
                                   <GrowingTextarea
                                        ref={titleInputRef}
                                        aria-label={t('task.titlePlaceholder')}
                                        className={cn('shrink-0 self-start text-[25px]! leading-[32px] font-semibold tracking-[-0.018em] placeholder:text-fg-subtle focus:outline-none', task?.completed ? 'text-fg-muted' : 'text-fg')}
                                        placeholder={t('task.titlePlaceholder')}
                                        value={formData.tempTitle}
                                        onChange={handleTitleChange}
                                        onKeyDown={handleTitleKeyDown}
                                   />

                                   {isNewTask && <TaskVariantSelector selectedType={taskType} onChange={handleVariantChange} />}

                                   {sidebar && (
                                        <div className="flex flex-col gap-3 @[860px]/card:col-start-2 @[860px]/card:row-span-2 @[860px]/card:row-start-1 @[860px]/card:pt-1">
                                             <div className="@[860px]/card:hidden">
                                                  <TaskPropertyChips properties={properties} open={showProperties} onToggle={() => setShowProperties((open) => !open)} panelId="task-properties" />
                                             </div>
                                             <div id="task-properties" className={cn('@[860px]/card:block', !showProperties && 'hidden')}>
                                                  {sidebar}
                                             </div>
                                        </div>
                                   )}

                                   <div className="flex min-w-0 flex-col gap-7">
                                   {waiting && task?.id && <ApprovalSummaryView taskId={task.id} />}

                                   {hasAgent && agentBrief && <AgentGoal brief={agentBrief} onChange={handleAgentBriefChange} />}

                                   {isBug && (
                                        <BugFields
                                             bugUrl={formData.bugUrl}
                                             bugScenario={formData.bugScenario}
                                             onBugUrlChange={(v) => { handleBugUrlChange(v); setBugFieldsError(false); }}
                                             onBugScenarioChange={handleBugScenarioChange}
                                             hasError={bugFieldsError}
                                        />
                                   )}

                                   <section className="flex flex-col gap-2" data-autosave-field>
                                        <h3 className="text-heading text-fg">{isBug ? 'Scenariusz' : t('task.description')}</h3>
                                        {isBug && <p className="text-caption text-fg-subtle">Im dokładniej opiszesz problem, tym szybciej go naprawimy. Opisz kroki, które prowadzą do błędu.</p>}
                                        <TaskDescription
                                             value={formData.tempDescription}
                                             onChange={handleDescriptionChange}
                                             taskId={task?.id}
                                             onImageClick={handleDescriptionImageClick}
                                             teamMembers={teamMembers}
                                        />
                                   </section>

                                   {!isNewTask && task && <CompletionCriteria value={task.definition_of_done} onChange={handleCriteriaChange} />}

                                   {hasAgent && agentBrief && <AgentContext brief={agentBrief} onChange={handleAgentBriefChange} />}

                                   {isStory && task?.id && !isNewTask && (
                                        <SubtaskList
                                             storyId={task.id}
                                             boardId={boardId!}
                                             columnId={task.column_id || formData.localColumnId || ''}
                                             subtasks={subtasks}
                                             onSubtaskOpen={isPage && onOpenTask ? onOpenTask : setOpenedSubtaskId}
                                             onRefresh={() => { refetchSubtasks(); fetchTaskData(); }}
                                             userId={user?.id}
                                        />
                                   )}

                                   {isStory && isNewTask && (
                                        <p className="flex items-center gap-2 text-small text-fg-subtle">
                                             <Layers className="size-4" strokeWidth={1.75} />
                                             {t('task.subtasksAvailableAfterSave')}
                                        </p>
                                   )}

                                   <Suspense fallback={<p className="text-small text-fg-muted">{t('task.loadingAttachments')}</p>}>
                                        <TaskAttachmentsSection
                                             isNewTask={isNewTask}
                                             taskId={task?.id}
                                             attachments={task?.attachments || []}
                                             localFilePreviews={localFilePreviews}
                                             onAddFiles={addFiles}
                                             onRemoveLocalFile={removeFile}
                                             currentUser={user}
                                             onTaskUpdate={fetchTaskData}
                                             onAttachmentsUpdate={fetchTaskData}
                                             onUploadAttachment={uploadAttachment}
                                        />
                                   </Suspense>

                                   {!isNewTask && task?.id && (
                                        <ActivityFeed
                                             taskId={task.id}
                                             comments={task.comments || []}
                                             currentUser={user}
                                             task={task}
                                             columns={columns}
                                             teamMembers={teamMembers}
                                             boardId={boardId}
                                             boardName={boardData?.title}
                                             taskTitle={task.title ?? undefined}
                                             onRefreshComments={fetchTaskData}
                                             onImagePreview={setPreviewImageUrl}
                                             onRestore={fetchTaskData}
                                        />
                                   )}
                                   </div>
                              </div>
                         </div>

                         {footer}

                         {isNewTask && (
                              <ActionFooter
                                   canCreate={Boolean(formData.tempTitle.trim())}
                                   isSaving={saving}
                                   onCreate={handleSave}
                                   onCancel={requestClose}
                              />
                         )}

                         {!isStory && (
                              <RecurringTaskModal
                                   isOpen={showRecurringModal}
                                   onClose={() => setShowRecurringModal(false)}
                                   isRecurring={task?.is_recurring || false}
                                   onToggleRecurring={(value) => {
                                        const changes = value
                                             ? { is_recurring: true, recurrence_interval: task?.recurrence_interval || 1, recurrence_type: task?.recurrence_type || 'weekly' }
                                             : { is_recurring: false, recurrence_interval: null, recurrence_type: null };
                                        updateTask(changes);
                                        if (currentTaskId) updateTaskMutation({ taskId: currentTaskId, data: changes, userId: user?.id });
                                   }}
                                   recurrenceInterval={task?.recurrence_interval ?? 1}
                                   onChangeInterval={(value) => { updateTask({ recurrence_interval: value }); if (currentTaskId) updateTaskMutation({ taskId: currentTaskId, data: { recurrence_interval: value }, userId: user?.id }); }}
                                   recurrenceType={task?.recurrence_type || 'weekly'}
                                   onChangeType={(value) => { updateTask({ recurrence_type: value }); if (currentTaskId) updateTaskMutation({ taskId: currentTaskId, data: { recurrence_type: value }, userId: user?.id }); }}
                                   recurrenceColumnId={task?.recurrence_column_id}
                                   currentColumnId={task?.column_id ?? undefined}
                                   onChangeColumn={(colId) => { updateTask({ recurrence_column_id: colId }); if (currentTaskId) updateTaskMutation({ taskId: currentTaskId, data: { recurrence_column_id: colId }, userId: user?.id }); }}
                                   columns={columns}
                              />
                         )}
                    </div>
                    )}
                    </motion.div>

                    {previewImageUrl && <ImagePreviewModal imageUrl={previewImageUrl} onClose={() => setPreviewImageUrl(null)} />}

                    {showUnsavedConfirm && (
                         <UnsavedChangesModal
                              isOpen={showUnsavedConfirm}
                              onClose={() => setShowUnsavedConfirm(false)}
                              onConfirmExit={confirmExit}
                              onSaveAndExit={saveAndExit}
                              isSaving={saving || isAutoSaving}
                         />
                    )}

                    {descriptionImages.length > 0 && (
                         <Lightbox
                              images={descriptionImages}
                              currentIndex={descriptionImageIndex}
                              isOpen={descriptionLightboxOpen}
                              onClose={handleDescriptionLightboxClose}
                              onNavigate={handleDescriptionImageNavigate}
                         />
                    )}

                    {openedSubtaskId && (
                         <SingleTaskView
                              taskId={openedSubtaskId}
                              mode="edit"
                              columnId={task?.column_id || formData.localColumnId || ''}
                              boardId={boardId}
                              onClose={() => {
                                   setOpenedSubtaskId(null);
                                   refetchSubtasks();
                              }}
                              onTaskUpdate={() => {
                                   refetchSubtasks();
                                   fetchTaskData();
                              }}
                              columns={columns}
                              statuses={propStatuses}
                              onOpenTask={() => setOpenedSubtaskId(null)}
                         />
                    )}
               </motion.div>
               )}
          </AnimatePresence>
     );
};

export default SingleTaskView;
