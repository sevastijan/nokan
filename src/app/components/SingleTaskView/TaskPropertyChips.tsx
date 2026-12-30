'use client';

import { cn } from '@/lib/utils';

/** One property shown as a chip. */
export interface TaskProperty {
     label: string;
     value: string;
     /** Draws the value in the warning colour. */
     late?: boolean;
}

/** Props of {@link TaskPropertyChips}. */
export interface TaskPropertyChipsProps {
     properties: TaskProperty[];
     /** Whether the editable properties are open below. */
     open: boolean;
     onToggle: () => void;
     /** Id of the panel the chips open. */
     panelId: string;
}

/** The facts of a card in one row; pressing any of them opens the fields to change them. */
export function TaskPropertyChips({ properties, open, onToggle, panelId }: TaskPropertyChipsProps) {
     const chip = 'inline-flex h-control-sm cursor-pointer items-center gap-1.5 rounded-full bg-bg-hover px-3.5 text-small text-fg transition-colors hover:bg-bg-active focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent';
     return (
          <div className="flex flex-wrap gap-1.5">
               {properties.map((property) => (
                    <button key={property.label} type="button" onClick={onToggle} aria-expanded={open} aria-controls={panelId} className={chip}>
                         <span className="text-fg-muted">{property.label}</span>
                         <span className={cn('max-w-48 truncate', property.late && 'text-warning')}>{property.value}</span>
                    </button>
               ))}
               <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={panelId} className={cn(chip, 'bg-transparent text-fg-muted underline underline-offset-[3px]')}>
                    {open ? 'Zwiń' : 'Zmień'}
               </button>
          </div>
     );
}
