import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

interface UseAutosaveProps {
     /** Saves pending changes; resolving to `false` counts as a failed save. */
     callback: () => Promise<void | boolean>;
     /** Debounce in milliseconds after the last change. */
     delay: number;
     /** Whether there is something to save. */
     shouldSave: boolean;
}

/**
 * Debounced autosave. Quiet by default: success is shown by the caller as a status text,
 * only failures raise a toast.
 *
 * @param props - {@link UseAutosaveProps}.
 * @returns `isAutoSaving` while a save runs, `lastSavedAt` (ms) after the last successful save
 *          and `failed` when the last save did not go through.
 */
export const useAutosave = ({ callback, delay, shouldSave }: UseAutosaveProps) => {
     const { t } = useTranslation();
     const timerRef = useRef<NodeJS.Timeout | null>(null);
     const [isAutoSaving, setIsAutoSaving] = useState(false);
     const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
     const [failed, setFailed] = useState(false);

     useEffect(() => {
          if (!shouldSave) {
               if (timerRef.current) {
                    clearTimeout(timerRef.current);
                    timerRef.current = null;
               }
               return;
          }

          if (timerRef.current) {
               clearTimeout(timerRef.current);
          }

          timerRef.current = setTimeout(async () => {
               try {
                    setIsAutoSaving(true);
                    const result = await callback();
                    if (result === false) throw new Error('Autosave returned false');
                    setFailed(false);
                    setLastSavedAt(Date.now());
               } catch (err) {
                    console.error('Autosave failed:', err);
                    setFailed(true);
                    toast.error(t('task.autoSaveFailed'));
               } finally {
                    setIsAutoSaving(false);
                    timerRef.current = null;
               }
          }, delay);

          return () => {
               if (timerRef.current) {
                    clearTimeout(timerRef.current);
                    timerRef.current = null;
               }
          };
     }, [shouldSave, callback, delay, t]);

     return { isAutoSaving, lastSavedAt, failed };
};
