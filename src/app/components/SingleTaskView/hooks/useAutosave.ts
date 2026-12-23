import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { AutosaveQueue, type AutosaveStatus } from '@/lib/autosave';
import { TASK_AUTOSAVE_TIMINGS } from '@/lib/taskDraft';

interface UseAutosaveProps {
     /** Saves pending changes; resolving to `false` counts as a failed save. */
     callback: () => Promise<void | boolean>;
     /** Whether there is something to save (and saving is allowed right now). */
     shouldSave: boolean;
     /** Changes with every edit (e.g. the edited record): each change restarts the pause. */
     revision: unknown;
}

/**
 * Autosave of the task card. A save waits for a pause in typing
 * ({@link TASK_AUTOSAVE_TIMINGS}), runs one at a time and is retried after a failure;
 * `flush` saves at once (leaving a field, closing the card, hiding the tab).
 * Quiet by default: success is shown by the caller as a status text, only a failure raises a toast.
 *
 * @param props - {@link UseAutosaveProps}.
 * @returns `isAutoSaving` while a save runs, `lastSavedAt` (ms) after the last successful save,
 *          `failed` when the last save did not go through and `flush`, which resolves to
 *          whether everything is saved.
 */
export const useAutosave = ({ callback, shouldSave, revision }: UseAutosaveProps) => {
     const { t } = useTranslation();
     const [status, setStatus] = useState<AutosaveStatus>('idle');
     const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
     const queueRef = useRef<AutosaveQueue<object> | null>(null);
     // The queue outlives renders: it always calls the newest callback
     const latest = useRef({ callback, shouldSave, t });
     latest.current = { callback, shouldSave, t };
     const failureShown = useRef(false);

     useEffect(() => {
          const queue = new AutosaveQueue<object>({
               ...TASK_AUTOSAVE_TIMINGS,
               save: async () => {
                    if (!latest.current.shouldSave) return;
                    const result = await latest.current.callback();
                    if (result === false) throw new Error('Autosave returned false');
                    setLastSavedAt(Date.now());
               },
               onStatus: (next) => {
                    setStatus(next);
                    // One toast per failure streak: retries keep failing quietly, the header shows the state
                    if (next === 'error' && !failureShown.current) {
                         failureShown.current = true;
                         toast.error(latest.current.t('task.autoSaveFailed'));
                    }
                    if (next === 'saved') failureShown.current = false;
               },
          });
          queueRef.current = queue;
          return () => {
               queue.dispose();
               if (queueRef.current === queue) queueRef.current = null;
          };
     }, []);

     // Every edit restarts the pause
     useEffect(() => {
          if (shouldSave) queueRef.current?.update({});
     }, [shouldSave, revision]);

     const flush = useCallback(async (): Promise<boolean> => {
          const queue = queueRef.current;
          if (!queue) return true;
          if (latest.current.shouldSave) queue.update({});
          try {
               await queue.flush();
               return true;
          } catch {
               return false;
          }
     }, []);

     return { isAutoSaving: status === 'saving', lastSavedAt, failed: status === 'error', flush };
};
