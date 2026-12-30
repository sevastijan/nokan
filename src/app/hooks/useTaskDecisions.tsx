'use client';

import { useCallback, useState } from 'react';
import { useDispatch } from 'react-redux';
import { toast } from 'sonner';
import { RejectTaskDialog } from '@/app/components/Dashboard/RejectTaskDialog';
import { apiSlice, useUpdateTaskMutation } from '@/app/store/apiSlice';
import { callRpc } from '@/app/store/rpcBaseQuery';
import { findColumn, type OverviewColumn, type OverviewTask } from '@/lib/dashboard';
import { dayKey } from '@/lib/today-queue';

/** Options of {@link useTaskDecisions}. */
export interface TaskDecisionsOptions<T> {
     /** Columns of the boards the tasks belong to. */
     columns: OverviewColumn[];
     userId?: string;
     /** The decision was made: the view moves on. Called before the change is saved. */
     onLeave: (subject: T) => void;
     /** The decision was taken back or not saved. */
     onRestore: (subject: T) => void;
}

/**
 * Accepting, rejecting and putting off a card, in one place for "Dziś" and the card itself.
 * Every decision can be taken back from the message that confirms it.
 *
 * @param options - {@link TaskDecisionsOptions}.
 * @returns Actions and the dialog that asks for the reason; the dialog has to be rendered.
 */
export function useTaskDecisions<T extends { task: OverviewTask }>({ columns, userId, onLeave, onRestore }: TaskDecisionsOptions<T>) {
     const dispatch = useDispatch();
     const [updateTask] = useUpdateTaskMutation();
     const [rejecting, setRejecting] = useState<T | null>(null);
     const [saving, setSaving] = useState(false);

     /** Loads fresh data for every open view. By tags, as the view that asked may already be closed. */
     const refresh = useCallback((boardId: string) => void dispatch(apiSlice.util.invalidateTags([{ type: 'Board', id: boardId }, 'UserTasks'])), [dispatch]);

     /** Saves task fields, moves on, and offers to put the old values back. */
     const settle = useCallback(
          async (subject: T, data: Record<string, unknown>, previous: Record<string, unknown>, message: string) => {
               onLeave(subject);
               const save = (fields: Record<string, unknown>) => updateTask({ taskId: subject.task.id, data: fields, userId }).unwrap();
               const undo = async () => {
                    await save(previous).catch(() => toast.error('Nie udało się cofnąć'));
                    refresh(subject.task.board_id);
                    onRestore(subject);
               };
               try {
                    await save(data);
                    refresh(subject.task.board_id);
                    toast(message, { action: { label: 'Cofnij', onClick: undo } });
               } catch {
                    toast.error('Nie zapisano zmiany. Spróbuj jeszcze raz.');
                    onRestore(subject);
               }
          },
          [onLeave, onRestore, refresh, updateTask, userId],
     );

     const accept = useCallback(
          (subject: T, message?: string) => {
               const { task } = subject;
               const done = findColumn(columns, task.board_id, 'done');
               return settle(subject, { completed: true, ...(done && { column_id: done.id }) }, { completed: false, ...(task.column_id && { column_id: task.column_id }) }, message ?? `${task.key ?? 'Karta'} zaakceptowana.`);
          },
          [columns, settle],
     );

     const snooze = useCallback(
          (subject: T) => {
               const tomorrow = new Date();
               tomorrow.setDate(tomorrow.getDate() + 1);
               return settle(subject, { snoozed_until: dayKey(tomorrow) }, { snoozed_until: null }, 'Wróci jutro.');
          },
          [settle],
     );

     const boardId = rejecting?.task.board_id;
     const backColumn = boardId ? (findColumn(columns, boardId, 'progress') ?? findColumn(columns, boardId, 'queue')) : undefined;

     const confirmReject = async (reason: string) => {
          if (!rejecting) return;
          const subject = rejecting;
          const { task } = subject;
          setSaving(true);
          try {
               const { commentId } = await callRpc('rejectTask', { taskId: task.id, columnId: backColumn?.id ?? null, reason });
               setRejecting(null);
               onLeave(subject);
               refresh(task.board_id);
               const undo = async () => {
                    try {
                         await updateTask({ taskId: task.id, data: { column_id: task.column_id, agent_output_url: task.agent_output_url ?? null }, userId }).unwrap();
                         await callRpc('deleteTaskComment', { commentId });
                    } catch {
                         toast.error('Nie udało się cofnąć');
                    }
                    refresh(task.board_id);
                    onRestore(subject);
               };
               toast(`${task.key ?? 'Karta'} wraca do agenta.`, { action: { label: 'Cofnij', onClick: undo } });
          } catch {
               toast.error('Nie udało się odrzucić karty. Spróbuj jeszcze raz.');
          } finally {
               setSaving(false);
          }
     };

     const dialog = <RejectTaskDialog taskTitle={rejecting ? rejecting.task.title || '' : null} backColumnTitle={backColumn?.title} busy={saving} onCancel={() => setRejecting(null)} onConfirm={confirmReject} />;

     return { accept, snooze, reject: setRejecting, dialog };
}
