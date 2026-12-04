'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button, Dialog, Field, Input, TaskKey } from '@/components/ui';
import { useUpdateBoardKeyMutation } from '@/app/store/apiSlice';
import { normalizeBoardKey } from '@/lib/task-key';

/**
 * Props of {@link BoardKeyDialog}.
 */
interface BoardKeyDialogProps {
     /** Whether the dialog is open. */
     open: boolean;
     /** Closes the dialog. */
     onClose: () => void;
     /** Board whose key is edited. */
     boardId: string;
     /** Current board key, e.g. `NG`. */
     currentKey?: string;
}

/**
 * Edits the board key that prefixes task keys (`NG` in `NG-12`).
 * Task numbers do not change, so `NG-12` becomes `NEW-12`.
 *
 * @param props - {@link BoardKeyDialogProps}
 * @returns The dialog.
 */
export default function BoardKeyDialog({ open, onClose, boardId, currentKey }: BoardKeyDialogProps) {
     const { t } = useTranslation();
     const [value, setValue] = useState(currentKey ?? '');
     const [error, setError] = useState<string | null>(null);
     const [updateBoardKey, { isLoading }] = useUpdateBoardKeyMutation();

     useEffect(() => {
          if (open) {
               setValue(currentKey ?? '');
               setError(null);
          }
     }, [open, currentKey]);

     const normalized = normalizeBoardKey(value);
     const unchanged = normalized === currentKey;

     /**
      * Validates and saves the key; server errors (e.g. key taken) are shown under the field.
      *
      * @param e - Submit event.
      */
     const handleSubmit = async (e: FormEvent) => {
          e.preventDefault();
          if (!normalized) {
               setError(t('board.taskKeyInvalid'));
               return;
          }
          if (unchanged) {
               onClose();
               return;
          }
          try {
               await updateBoardKey({ boardId, key: normalized }).unwrap();
               toast.success(t('board.taskKeySaved', { key: normalized }));
               onClose();
          } catch (err) {
               const message = (err as { error?: string })?.error;
               setError(message || t('board.taskKeyFailed'));
          }
     };

     return (
          <Dialog
               open={open}
               onClose={onClose}
               title={t('board.taskKey')}
               description={t('board.taskKeyDescription')}
               footer={
                    <>
                         <Button onClick={onClose}>{t('common.cancel')}</Button>
                         <Button variant="primary" type="submit" form="board-key-form" disabled={isLoading}>
                              {isLoading ? t('common.saving') : t('common.save')}
                         </Button>
                    </>
               }
          >
               <form id="board-key-form" onSubmit={handleSubmit} className="flex flex-col gap-3">
                    <Field label={t('board.taskKey')} htmlFor="board-key-input" error={error ?? undefined} help={t('board.taskKeyHelp')}>
                         <Input
                              id="board-key-input"
                              value={value}
                              maxLength={5}
                              autoComplete="off"
                              spellCheck={false}
                              invalid={!!error}
                              className="font-mono uppercase"
                              onChange={(e) => {
                                   setValue(e.target.value.toUpperCase());
                                   setError(null);
                              }}
                         />
                    </Field>
                    <p className="text-small text-fg-muted">
                         {t('board.taskKeyPreview')} <TaskKey>{`${normalized ?? (value || '…')}-12`}</TaskKey>
                    </p>
               </form>
          </Dialog>
     );
}
