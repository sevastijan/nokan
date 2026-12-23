'use client';

import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import {
     useGetTaskByIdQuery,
     useUpdateTaskMutation,
     useAddTaskMutation,
     useUploadAttachmentMutation,
     useGetTeamMembersByBoardIdQuery,
     useRemoveTaskMutation,
     useAddNotificationMutation,
     useGetBoardQuery,
     useGetPrioritiesQuery,
     useUpdateTaskCollaboratorsMutation,
} from '@/app/store/apiSlice';
import { TaskDetail, User, Attachment } from '@/app/types/globalTypes';
import { pickUpdatable } from '@/app/utils/helpers';
import { DirtyFields, pickFields } from '@/lib/taskDraft';
import { triggerEmailNotification, notifyTaskStakeholders } from '@/app/lib/email/triggerNotification';

export const useTaskManagement = ({
     taskId: propTaskId,
     mode,
     columnId,
     boardId,
     currentUser,
     initialStartDate,
     onTaskUpdate,
     onTaskAdded,
     onClose,
     propStatuses,
}: {
     taskId?: string;
     mode: 'add' | 'edit';
     columnId?: string;
     boardId: string;
     currentUser?: User;
     initialStartDate?: string;
     onTaskUpdate?: (task: TaskDetail) => void;
     onTaskAdded?: (task: TaskDetail) => void;
     onClose: () => void;
     propStatuses?: Array<{ id: string; label: string; color: string }>;
}) => {
     const isNewTask = mode === 'add';
     const [currentTaskId, setCurrentTaskId] = useState<string | null>(isNewTask ? null : propTaskId || null);
     const [task, setTask] = useState<TaskDetail | null>(null);
     const [error, setError] = useState<string | null>(null);
     const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
     const [pendingAttachments, setPendingAttachments] = useState<File[]>([]);

     // Fields edited here that the server does not have yet: fresh data must not overwrite them
     const dirty = useRef(new DirtyFields<TaskDetail>());
     // Newest task state, readable by a save that starts before the next render
     const taskRef = useRef<TaskDetail | null>(null);
     taskRef.current = task;

     /**
      * Takes task data from the server without dropping local edits that are not saved yet.
      *
      * @param fresh - Task as fetched
      */
     const applyFetchedTask = useCallback((fresh: TaskDetail) => {
          // Another task replaces the edited one: its edits do not carry over
          if (taskRef.current && taskRef.current.id !== fresh.id) dirty.current.reset();
          setTask((prev) => (prev && prev.id === fresh.id ? dirty.current.overlay(fresh, prev) : fresh));
          setHasUnsavedChanges(dirty.current.hasPending());
     }, []);

     const prevUserId = useRef<string | null | undefined>(null);
     const prevColumnId = useRef<string | null | undefined>(null);
     const prevDueDate = useRef<string | null | undefined>(null);
     const prevPriority = useRef<string | null | undefined>(null);

     const { data: boardData } = useGetBoardQuery(boardId, { skip: !boardId });

     const { data: fetchedTask, error: fetchError, isLoading, refetch: refetchTask } = useGetTaskByIdQuery({ taskId: currentTaskId! }, { skip: !currentTaskId });

     const [updateTaskMutation, { isLoading: saving }] = useUpdateTaskMutation();
     const [addTaskMutation] = useAddTaskMutation();
     const [uploadAttachmentMutation] = useUploadAttachmentMutation();
     const [removeTaskMutation] = useRemoveTaskMutation();
     const [updateCollaboratorsMutation] = useUpdateTaskCollaboratorsMutation();

     const { data: teamMembers = [] } = useGetTeamMembersByBoardIdQuery(boardId, { skip: !boardId });

     const { data: priorities = [] } = useGetPrioritiesQuery();
     const [statuses, setStatuses] = useState<Array<{ id: string; label: string; color: string }>>(propStatuses || []);

     const [addNotification] = useAddNotificationMutation();

     const normalPriorityId = useMemo(() => {
          return priorities.find((p) => p.label.toLowerCase() === 'normal')?.id || null;
     }, [priorities]);

     useEffect(() => {
          if (propStatuses && propStatuses.length > 0) {
               setStatuses(propStatuses);
               return;
          }

          if (!boardId) return;

          const fetchStatuses = async () => {
               try {
                    const response = await fetch(`/api/statuses?board_id=${boardId}`);
                    if (response.ok) {
                         const data = await response.json();
                         setStatuses(data);
                    }
               } catch (error) {
                    console.error('Error fetching statuses:', error);
               }
          };

          fetchStatuses();
     }, [boardId, propStatuses]);

     useEffect(() => {
          if (isLoading) return;

          if (fetchedTask && statuses.length > 0) {
               const taskWithStatuses = {
                    ...fetchedTask,
                    statuses,
                    status_id: fetchedTask.status_id || statuses[0]?.id || null,
               };

               applyFetchedTask(taskWithStatuses);
               setError(null);
               prevUserId.current = fetchedTask.user_id;
               prevColumnId.current = fetchedTask.column_id;
               prevDueDate.current = fetchedTask.due_date;
               prevPriority.current = fetchedTask.priority;

               if (pendingAttachments.length > 0) {
                    pendingAttachments.forEach(async (file) => {
                         try {
                              if (currentTaskId) {
                                   const result = await uploadAttachmentMutation({
                                        file,
                                        taskId: currentTaskId,
                                        userId: currentUser?.id,
                                   }).unwrap();
                                   setTask((prev) => {
                                        if (!prev) return prev;
                                        const newList: Attachment[] = prev.attachments ? [...prev.attachments, result] : [result];
                                        return { ...prev, attachments: newList, statuses };
                                   });
                              }
                         } catch {
                              setError('Failed to upload attachment');
                         }
                    });
                    setPendingAttachments([]);
               }
          } else if (!isNewTask && fetchError) {
               setError('Task not found');
          }
     }, [isLoading, fetchedTask, fetchError, pendingAttachments, currentTaskId, uploadAttachmentMutation, isNewTask, statuses, applyFetchedTask]);

     useEffect(() => {
          if (isNewTask && statuses.length > 0 && !task) {
               const initialDate = initialStartDate ?? null;
               const pendingStatus = statuses.find((s) => s.label.toLowerCase() === 'oczekujące') || statuses[0];

               const initial: TaskDetail = {
                    id: '',
                    title: '',
                    description: '',
                    column_id: columnId || '',
                    board_id: boardId,
                    priority: normalPriorityId, // DOMYŚLNY "NORMAL" OD RAZU
                    user_id: currentUser?.id || null,
                    order: 0,
                    completed: false,
                    created_at: undefined,
                    updated_at: undefined,
                    images: undefined,
                    assignee: currentUser
                         ? {
                                id: currentUser.id,
                                name: currentUser.name,
                                email: currentUser.email,
                                image: currentUser.image,
                           }
                         : null,
                    start_date: initialDate,
                    end_date: initialDate,
                    due_date: null,
                    status_id: pendingStatus?.id || null,
                    priority_info: null,
                    attachments: [],
                    comments: [],
                    imagePreview: null,
                    statuses,
                    hasUnsavedChanges: false,
                    bug_url: null,
                    bug_scenario: null,
               };

               setTask(initial);
               setHasUnsavedChanges(false);
               setError(null);
               setCurrentTaskId(null);
               setPendingAttachments([]);
               prevUserId.current = null;
          }
     }, [isNewTask, boardId, currentUser, initialStartDate, columnId, statuses, task, normalPriorityId]);

     useEffect(() => {
          if (isNewTask && columnId) {
               setTask((prev) => {
                    if (!prev) return prev;
                    if (prev.column_id !== columnId) {
                         return { ...prev, column_id: columnId };
                    }
                    return prev;
               });
          }
     }, [isNewTask, columnId]);

     const updateTask = useCallback((changes: Partial<TaskDetail>) => {
          if (taskRef.current) taskRef.current = { ...taskRef.current, ...changes };
          setTask((prev) => {
               if (!prev) return prev;
               const updated = { ...prev, ...changes };
               return updated;
          });
          dirty.current.mark(changes);
          setHasUnsavedChanges(true);
     }, []);

     const uploadAttachment = useCallback(
          async (file: File) => {
               if (currentTaskId) {
                    try {
                         const result = await uploadAttachmentMutation({
                              file,
                              taskId: currentTaskId,
                              userId: currentUser?.id,
                         }).unwrap();
                         setTask((prev) => {
                              if (!prev) return prev;
                              const newList: Attachment[] = prev.attachments ? [...prev.attachments, result] : [result];
                              return { ...prev, attachments: newList };
                         });
                         return result;
                    } catch (error) {
                         console.error('Upload error:', error);
                         setError('Failed to upload attachment');
                         return null;
                    }
               } else {
                    setPendingAttachments((prev) => [...prev, file]);
                    return null;
               }
          },
          [currentTaskId, uploadAttachmentMutation],
     );

     const saveExistingTask = useCallback(async (): Promise<boolean> => {
          if (!currentTaskId || !task) return false;
          const payload: Partial<TaskDetail> = pickUpdatable(task);
          const prevAssigned = prevUserId.current;
          const prevColumn = prevColumnId.current;
          const prevDue = prevDueDate.current;
          const prevPriorityVal = prevPriority.current;

          const saving = dirty.current.beginSave();
          let sent = false;
          try {
               const result = await updateTaskMutation({
                    taskId: currentTaskId,
                    data: payload,
                    userId: currentUser?.id,
               }).unwrap();
               sent = true;
               dirty.current.endSave(saving, true);

               const boardName = boardData?.title;

               if (result.user_id && result.user_id !== prevAssigned) {
                    await addNotification({
                         user_id: result.user_id,
                         type: 'task_assigned',
                         task_id: result.id,
                         board_id: result.board_id,
                         message: `You've been assigned to "${result.title}"`,
                    });

                    triggerEmailNotification({
                         type: 'task_assigned',
                         taskId: result.id,
                         taskTitle: result.title,
                         boardId: result.board_id,
                         boardName,
                         recipientId: result.user_id,
                         metadata: { assignerName: currentUser?.name || 'Someone' },
                    });
               }

               if (prevAssigned && prevAssigned !== result.user_id && prevAssigned !== currentUser?.id) {
                    triggerEmailNotification({
                         type: 'task_unassigned',
                         taskId: result.id,
                         taskTitle: result.title,
                         boardId: result.board_id,
                         boardName,
                         recipientId: prevAssigned,
                         metadata: { unassignerName: currentUser?.name || 'Someone' },
                    });
               }

               if (result.column_id && result.column_id !== prevColumn) {
                    const oldColumnName = boardData?.columns?.find((c) => c.id === prevColumn)?.title || 'Unknown';
                    const newColumnName = boardData?.columns?.find((c) => c.id === result.column_id)?.title || 'Unknown';

                    notifyTaskStakeholders(
                         {
                              type: 'status_changed',
                              taskId: result.id,
                              taskTitle: result.title,
                              boardId: result.board_id,
                              boardName,
                              metadata: { oldStatus: oldColumnName, newStatus: newColumnName },
                         },
                         { assigneeId: result.user_id, creatorId: task.created_by, currentUserId: currentUser?.id },
                    );
               }

               if (result.due_date !== prevDue) {
                    notifyTaskStakeholders(
                         {
                              type: 'due_date_changed',
                              taskId: result.id,
                              taskTitle: result.title,
                              boardId: result.board_id,
                              boardName,
                              metadata: { newDueDate: result.due_date || 'Removed' },
                         },
                         { assigneeId: result.user_id, creatorId: task.created_by, currentUserId: currentUser?.id },
                    );
               }

               if (result.user_id !== prevAssigned && task.created_by && task.created_by !== currentUser?.id) {
                    if (task.created_by !== result.user_id && task.created_by !== prevAssigned) {
                         const assigneeName = teamMembers.find((m) => m.id === result.user_id)?.name;
                         const assignerName = currentUser?.name || 'Ktoś';

                         triggerEmailNotification({
                              type: 'task_assigned',
                              taskId: result.id,
                              taskTitle: result.title,
                              boardId: result.board_id,
                              boardName,
                              recipientId: task.created_by,
                              metadata: {
                                   assignerName: assigneeName ? `${assignerName} przypisał/a: ${assigneeName}` : `${assignerName} usunął/ęła przypisanie`,
                              },
                         });
                    }
               }

               if (result.priority !== prevPriorityVal) {
                    const oldPriorityLabel = priorities.find((p) => p.id === prevPriorityVal)?.label || 'Brak';
                    const newPriorityLabel = priorities.find((p) => p.id === result.priority)?.label || 'Brak';

                    notifyTaskStakeholders(
                         {
                              type: 'priority_changed',
                              taskId: result.id,
                              taskTitle: result.title,
                              boardId: result.board_id,
                              boardName,
                              metadata: { oldPriority: oldPriorityLabel, newPriority: newPriorityLabel },
                         },
                         { assigneeId: result.user_id, creatorId: task.created_by, currentUserId: currentUser?.id },
                    );
               }

               prevUserId.current = result.user_id;
               prevColumnId.current = result.column_id;
               prevDueDate.current = result.due_date;
               prevPriority.current = result.priority;
               setHasUnsavedChanges(dirty.current.hasPending());
               onTaskUpdate?.(result);
               return true;
          } catch (err) {
               // A failure of a later step (notifications) does not make the saved fields dirty again
               if (!sent) dirty.current.endSave(saving, false);
               console.error('Failed to update task:', err);
               setError('Failed to update task');
               return false;
          }
     }, [currentTaskId, task, updateTaskMutation, onTaskUpdate, addNotification, boardData, currentUser, priorities, teamMembers]);

     const saveNewTask = useCallback(async (): Promise<string | false> => {
          if (!task || !columnId) return false;
          const isBug = task.type === 'bug';
          const payload: Partial<TaskDetail> & { column_id: string } = {
               column_id: columnId,
               title: task.title,
               description: task.description,
               board_id: boardId,
               priority: task.priority ?? normalPriorityId,
               user_id: isBug ? null : (task.user_id ?? null),
               created_by: currentUser?.id ?? null,
               start_date: task.start_date ?? null,
               end_date: task.end_date ?? null,
               due_date: task.due_date ?? null,
               status_id: task.status_id ?? null,
               type: task.type ?? 'task',
               ...(isBug && {
                    bug_url: task.bug_url ?? null,
                    bug_scenario: task.bug_scenario ?? null,
               }),
          };

          try {
               const result = await addTaskMutation(payload).unwrap();
               setCurrentTaskId(result.id);
               dirty.current.reset();
               setHasUnsavedChanges(false);
               setTask((prev) => {
                    if (!prev) return prev;
                    return {
                         ...prev,
                         id: result.id,
                         created_at: result.created_at ?? prev.created_at,
                         updated_at: result.updated_at ?? prev.updated_at,
                    };
               });

               // Save collaborators if any were selected
               if (task.collaborators && task.collaborators.length > 0) {
                    try {
                         await updateCollaboratorsMutation({
                              taskId: result.id,
                              collaboratorIds: task.collaborators.map((c) => c.id),
                              boardId,
                         }).unwrap();
                    } catch (collabErr) {
                         console.error('Failed to save collaborators:', collabErr);
                    }
               }

               if (result.user_id) {
                    await addNotification({
                         user_id: result.user_id,
                         type: 'task_assigned',
                         task_id: result.id,
                         board_id: result.board_id,
                         message: `You've been assigned to "${result.title}"`,
                    });

                    triggerEmailNotification({
                         type: 'task_assigned',
                         taskId: result.id,
                         taskTitle: result.title,
                         boardId: result.board_id,
                         boardName: boardData?.title,
                         recipientId: result.user_id,
                         metadata: { assignerName: currentUser?.name || 'Someone' },
                    });
               }

               onTaskAdded?.({
                    ...task,
                    id: result.id,
                    column_id: result.column_id,
                    board_id: result.board_id,
                    created_at: result.created_at ?? undefined,
                    updated_at: result.updated_at ?? undefined,
               });
               return result.id;
          } catch (err) {
               console.error('Failed to create task:', err);
               setError('Failed to create task');
               return false;
          }
     }, [task, columnId, boardId, addTaskMutation, onTaskAdded, addNotification, boardData, currentUser, normalPriorityId, updateCollaboratorsMutation]);

     const deleteTask = useCallback(async () => {
          if (!currentTaskId || !task) return;
          const effectiveColumnId = columnId || task.column_id;
          if (!effectiveColumnId) {
               setError('Cannot delete: missing column information');
               return;
          }
          try {
               await removeTaskMutation({
                    taskId: currentTaskId,
                    columnId: effectiveColumnId,
               }).unwrap();
               onClose();
          } catch {
               setError('Failed to delete task');
          }
     }, [currentTaskId, task, columnId, removeTaskMutation, onClose]);

     const fetchTaskData = useCallback(async () => {
          if (currentTaskId) {
               try {
                    const { data } = await refetchTask();
                    if (data && statuses.length > 0) {
                         applyFetchedTask({
                              ...data,
                              statuses,
                              status_id: data.status_id || statuses[0]?.id || null,
                         });
                    }
               } catch (err) {
                    console.error('Failed to refetch task:', err);
               }
          }
     }, [currentTaskId, refetchTask, statuses, applyFetchedTask]);

     const autoSaveTask = useCallback(async (): Promise<boolean> => {
          const current = taskRef.current;
          if (!currentTaskId || !current) return false;
          if (!dirty.current.hasPending()) return true;

          // Only the edited fields go out: values the view filled in on its own (e.g. a default status) are not changes
          const saving = dirty.current.beginSave();
          const payload: Partial<TaskDetail> = pickFields(pickUpdatable(current), saving);

          try {
               if (Object.keys(payload).length > 0) {
                    await updateTaskMutation({
                         taskId: currentTaskId,
                         data: payload,
                         userId: currentUser?.id,
                    }).unwrap();
               }
               dirty.current.endSave(saving, true);

               prevUserId.current = current.user_id;
               prevColumnId.current = current.column_id;
               prevDueDate.current = current.due_date;
               prevPriority.current = current.priority;

               // Edits made while the save was running stay unsaved
               setHasUnsavedChanges(dirty.current.hasPending());

               return true;
          } catch (err) {
               dirty.current.endSave(saving, false);
               console.error('Autosave failed:', err);
               return false;
          }
     }, [currentTaskId, updateTaskMutation, currentUser?.id]);

     return {
          task,
          loading: isLoading,
          saving,
          error,
          hasUnsavedChanges,
          isNewTask,
          updateTask,
          saveNewTask,
          saveExistingTask,
          deleteTask,
          fetchTaskData,
          uploadAttachment,
          teamMembers,
          updateTaskMutation,
          currentTaskId,
          uploadAttachmentMutation,
          autoSaveTask,
          boardData,
     };
};
