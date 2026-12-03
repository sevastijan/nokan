import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Props of {@link Field}.
 */
export interface FieldProps {
     /** Visible label above the control. Every field has one; placeholders never replace it. */
     label: ReactNode;
     /** Id of the control, links the label to it. */
     htmlFor?: string;
     /** Helper sentence under the control. */
     help?: ReactNode;
     /** Error sentence that says how to fix the value; replaces `help` and turns red. */
     error?: ReactNode;
     /** The control (Input, Select, ...). */
     children: ReactNode;
     /** Extra classes for the wrapper. */
     className?: string;
}

/**
 * Label + control + helper/error text, laid out as in the design system (`nk-field`).
 */
export function Field({ label, htmlFor, help, error, children, className }: FieldProps) {
     const message = error ?? help;
     return (
          <div className={cn('flex flex-col gap-1.5', className)}>
               <label htmlFor={htmlFor} className="text-caption font-medium text-fg-muted">
                    {label}
               </label>
               {children}
               {message && <p className={cn('text-caption', error ? 'text-danger' : 'text-fg-subtle')}>{message}</p>}
          </div>
     );
}
