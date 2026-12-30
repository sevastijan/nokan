'use client';

import { useId } from 'react';
import { cn } from '@/lib/utils';

/** Props of {@link SwitchRow}. */
export interface SwitchRowProps {
     /** What the switch turns on. */
     label: string;
     /** One line of help below the label. */
     description?: string;
     checked: boolean;
     onChange: (checked: boolean) => void;
     disabled?: boolean;
}

/** A setting that is on or off; the whole row reacts to a tap. */
export function SwitchRow({ label, description, checked, onChange, disabled }: SwitchRowProps) {
     const id = useId();
     return (
          <button
               type="button"
               role="switch"
               aria-checked={checked}
               aria-labelledby={`${id}-label`}
               aria-describedby={description ? `${id}-help` : undefined}
               disabled={disabled}
               onClick={() => onChange(!checked)}
               className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-5 border-b border-border py-2.5 text-left last:border-b-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg disabled:cursor-not-allowed disabled:opacity-60"
          >
               <span className="min-w-0">
                    <span id={`${id}-label`} className="block text-fg">
                         {label}
                    </span>
                    {description && (
                         <span id={`${id}-help`} className="block text-small text-fg-muted">
                              {description}
                         </span>
                    )}
               </span>
               <span aria-hidden className={cn('relative h-7 w-12 shrink-0 rounded-full border transition-colors', checked ? 'border-fg bg-fg' : 'border-border-control bg-bg-active')}>
                    <span className={cn('absolute top-[3px] left-[3px] size-5 rounded-full transition-transform', checked ? 'translate-x-5 bg-bg-surface' : 'bg-fg-muted')} />
               </span>
          </button>
     );
}
