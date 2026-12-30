'use client';

import { useId, type ReactNode } from 'react';
import { motion } from 'framer-motion';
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
 * Row of chips for view switches and filter scopes; the ink fill slides to the selected one.
 *
 * @example
 * <SegmentedControl aria-label="Widok" value={view} onChange={setView}
 *   options={[{ value: 'board', label: 'Tablica' }, { value: 'list', label: 'Lista' }]} />
 */
export function SegmentedControl<T extends string>({ options, value, onChange, className, ...props }: SegmentedControlProps<T>) {
     const marker = useId();
     return (
          <div role="group" aria-label={props['aria-label']} className={cn('inline-flex gap-1.5', className)}>
               {options.map((option) => {
                    const selected = option.value === value;
                    return (
                         <button
                              key={option.value}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => onChange(option.value)}
                              className={cn(
                                   'relative isolate inline-flex h-control-sm cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-small font-medium transition-colors',
                                   'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent [&_svg]:size-4',
                                   selected ? 'text-bg-app' : 'bg-bg-chrome-hover text-fg hover:bg-bg-active',
                              )}
                         >
                              {selected && <motion.span aria-hidden layoutId={marker} transition={{ type: 'tween', duration: 0.2, ease: [0.2, 0, 0, 1] }} className="absolute inset-0 -z-10 bg-fg" style={{ borderRadius: 999 }} />}
                              {option.icon}
                              {option.label}
                         </button>
                    );
               })}
          </div>
     );
}
