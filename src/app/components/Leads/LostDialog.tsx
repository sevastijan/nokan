'use client';

import { useEffect, useState } from 'react';
import { Button, Dialog, Field, Input } from '@/components/ui';

/** Reasons met most often; any other can be typed. */
const COMMON_REASONS = ['Za drogo', 'Wybrał inną firmę', 'Za daleko', 'Brak odpowiedzi'];

/** Props of {@link LostDialog}. */
export interface LostDialogProps {
     /** Who the lead is; null closes the dialog. */
     person: string | null;
     onCancel: () => void;
     onConfirm: (reason: string) => void;
}

/** Asks why a lead was lost, so the reasons can be compared later. */
export function LostDialog({ person, onCancel, onConfirm }: LostDialogProps) {
     const [reason, setReason] = useState('');
     const open = person !== null;

     useEffect(() => {
          if (open) setReason('');
     }, [open]);

     return (
          <Dialog
               open={open}
               onClose={onCancel}
               size="form"
               title={`${person ?? ''}: przegrana`}
               footer={
                    <>
                         <Button variant="ghost" onClick={onCancel}>
                              Anuluj
                         </Button>
                         <Button variant="primary" disabled={!reason.trim()} onClick={() => onConfirm(reason.trim())}>
                              Zamknij leada
                         </Button>
                    </>
               }
          >
               <div className="flex flex-col gap-3">
                    <div className="flex flex-wrap gap-2">
                         {COMMON_REASONS.map((text) => (
                              <Button key={text} variant="soft" size="sm" aria-pressed={reason === text} onClick={() => setReason(text)}>
                                   {text}
                              </Button>
                         ))}
                    </div>
                    <Field label="Powód" htmlFor="lost-reason">
                         <Input id="lost-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
                    </Field>
               </div>
          </Dialog>
     );
}
