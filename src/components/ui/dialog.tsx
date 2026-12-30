'use client';

import type { ReactNode } from 'react';
import { Dialog as HeadlessDialog, DialogBackdrop, DialogPanel, DialogTitle, Description } from '@headlessui/react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { IconButton } from './icon-button';

/** Dialog widths from the design system: confirm 440, form 520, task detail 880. */
export type DialogSize = 'confirm' | 'form' | 'detail';

const SIZE_CLASSES: Record<DialogSize, string> = {
     confirm: 'max-w-[440px]',
     form: 'max-w-[520px]',
     detail: 'max-w-[880px]',
};

/**
 * Props of {@link Dialog}.
 */
export interface DialogProps {
     /** Whether the dialog is open. */
     open: boolean;
     /** Called on Esc, backdrop click or the close button. */
     onClose: () => void;
     /** Title that says what happens, e.g. "Usunąć zadanie BLM-128?". */
     title: ReactNode;
     /** Optional one-line description under the title (read by screen readers). */
     description?: ReactNode;
     /** Body content. */
     children?: ReactNode;
     /** Footer actions, secondary first then primary; right-aligned on `bg-surface`. */
     footer?: ReactNode;
     /** Width preset. */
     size?: DialogSize;
     /** Hide the close icon in the header. */
     hideClose?: boolean;
     /** Extra classes for the panel. */
     className?: string;
}

/**
 * The only modal in Nokan. Built on Headless UI for focus trap, Esc and scroll lock.
 *
 * @example
 * <Dialog open={open} onClose={close} title="Nowe zadanie"
 *   footer={<><Button onClick={close}>Anuluj</Button><Button variant="primary">Utwórz</Button></>}>
 *   ...
 * </Dialog>
 */
export function Dialog({ open, onClose, title, description, children, footer, size = 'form', hideClose = false, className }: DialogProps) {
     return (
          <HeadlessDialog open={open} onClose={onClose} className="relative z-50">
               <DialogBackdrop transition className="fixed inset-0 bg-overlay transition-opacity duration-150 data-closed:opacity-0" />
               <div className="fixed inset-0 flex w-screen items-end justify-center overflow-y-auto p-3 pb-[calc(12px+env(safe-area-inset-bottom))] md:items-center md:p-4">
                    <DialogPanel
                         transition
                         className={cn(
                              'max-h-full w-full overflow-y-auto rounded-[18px] bg-bg-raised text-fg shadow-overlay',
                              'transition duration-150 data-closed:scale-[0.98] data-closed:opacity-0',
                              SIZE_CLASSES[size],
                              className,
                         )}
                    >
                         <div className="flex items-center gap-2 border-b border-border-subtle px-6 py-4">
                              <div className="min-w-0 flex-1">
                                   <DialogTitle className="text-heading text-fg">{title}</DialogTitle>
                                   {description && <Description className="mt-0.5 text-small text-fg-muted">{description}</Description>}
                              </div>
                              {!hideClose && <IconButton aria-label="Zamknij" size="sm" icon={<X />} onClick={onClose} />}
                         </div>
                         {children && <div className="flex flex-col gap-4 p-6">{children}</div>}
                         {footer && (
                              <div className="flex justify-end gap-2 border-t border-border-subtle bg-bg-surface px-6 py-3">{footer}</div>
                         )}
                    </DialogPanel>
               </div>
          </HeadlessDialog>
     );
}
