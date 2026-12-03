'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** One option of a {@link SegmentedControl}. */
export interface SegmentedOption<T extends string> {
     /** Value reported on change. */
     value: T;
     /** Visible label. */
     label: ReactNode;
     /** Optional 16px icon. */
     icon?: ReactNode;
}

/**
 * Props of {@link SegmentedControl}.
 */
export interface SegmentedControlProps<T extends string> {
     /** 2 to 4 mutually exclusive options; use a filter menu for more. */
     options: SegmentedOption<T>[];
     /** Selected value. */
     value: T;
     /** Called with the newly selected value. */
     onChange: (value: T) => void;
     /** Accessible name of the group. */
     'aria-label': string;
     /** Extra classes. */
     className?: string;
}

/**
 * Segmented control for view switches and filter scopes. One selected style only.
 *
 * @example
 * <SegmentedControl aria-label="Widok" value={view} onChange={setView}
 *   options={[{ value: 'board', label: 'Tablica' }, { value: 'list', label: 'Lista' }]} />
 */
export function SegmentedControl<T extends string>({ options, value, onChange, className, ...props }: SegmentedControlProps<T>) {
     return (
          <div role="group" aria-label={props['aria-label']} className={cn('inline-flex gap-0.5 rounded-md border border-border bg-bg-app p-0.5', className)}>
               {options.map((option) => {
                    const selected = option.value === value;
                    return (
                         <button
                              key={option.value}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => onChange(option.value)}
                              className={cn(
                                   'inline-flex h-[26px] items-center gap-1.5 rounded-sm px-2.5 text-small font-medium transition-colors',
                                   'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent [&_svg]:size-4',
                                   selected ? 'bg-bg-active text-fg' : 'text-fg-muted hover:text-fg',
                              )}
                         >
                              {option.icon}
                              {option.label}
                         </button>
                    );
               })}
          </div>
     );
}
