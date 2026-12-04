'use client';

import { useEffect, useState } from 'react';
import { Button, Dialog, Field, Textarea } from '@/components/ui';

/** Longest reason accepted by the server (kept in step with MAX_REJECTION_REASON). */
const MAX_REASON = 2000;

export interface RejectTaskDialogProps {
     /** Title of the task being rejected; null closes the dialog. */
     taskTitle: string | null;
     /** Name of the column the task goes back to, if any. */
     backColumnTitle?: string | null;
     /** True while the rejection is saved. */
     busy?: boolean;
     onCancel: () => void;
     /** Called with the reason (may be empty). */
     onConfirm: (reason: string) => void;
}

/**
 * Asks for an optional reason before a task is rejected; the reason becomes a comment the
 * agent reads before it picks the task up again.
 *
 * @param props - {@link RejectTaskDialogProps}.
 * @returns The dialog.
 */
export function RejectTaskDialog({ taskTitle, backColumnTitle, busy, onCancel, onConfirm }: RejectTaskDialogProps) {
     const [reason, setReason] = useState('');
     const open = taskTitle !== null;

     useEffect(() => {
          if (open) setReason('');
     }, [open]);

     return (
          <Dialog
               open={open}
               onClose={busy ? () => undefined : onCancel}
               size="form"
               title={`Odrzucić „${taskTitle || 'Bez tytułu'}”?`}
               description={backColumnTitle ? `Zadanie wróci do kolumny ${backColumnTitle}, a wynik agenta zostanie wycofany.` : 'Wynik agenta zostanie wycofany.'}
               footer={
                    <>
                         <Button variant="ghost" disabled={busy} onClick={onCancel}>
                              Anuluj
                         </Button>
                         <Button variant="primary" disabled={busy} onClick={() => onConfirm(reason.trim())}>
                              Odrzuć
                         </Button>
                    </>
               }
          >
               <Field label="Powód (opcjonalnie)" htmlFor="reject-reason" help="Trafi jako komentarz do zadania. Agent przeczyta go przed poprawką.">
                    <Textarea
                         id="reject-reason"
                         rows={4}
                         maxLength={MAX_REASON}
                         value={reason}
                         autoFocus
                         placeholder="Co poprawić?"
                         onChange={(e) => setReason(e.target.value)}
                         onKeyDown={(e) => {
                              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !busy) onConfirm(reason.trim());
                         }}
                    />
               </Field>
          </Dialog>
     );
}
