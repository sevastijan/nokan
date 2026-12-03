'use client';

import { Button, Dialog } from '@/components/ui';
import { ConfirmDialogProps } from '@/app/types/globalTypes';

/**
 * Confirmation dialog (440px) for destructive or irreversible actions.
 *
 * @param props - {@link ConfirmDialogProps}; `type` picks the confirm button style.
 * @returns The dialog, or nothing when closed.
 */
const ConfirmDialog = ({ isOpen, title, message, confirmText = 'OK', cancelText = 'Anuluj', onConfirm, onCancel, type = 'warning' }: ConfirmDialogProps) => (
     <Dialog
          open={isOpen}
          onClose={onCancel}
          size="confirm"
          title={title}
          description={message}
          footer={
               <>
                    <Button variant="ghost" onClick={onCancel}>
                         {cancelText}
                    </Button>
                    <Button variant={type === 'danger' ? 'danger-solid' : 'primary'} onClick={onConfirm} autoFocus>
                         {confirmText}
                    </Button>
               </>
          }
     />
);

export default ConfirmDialog;
