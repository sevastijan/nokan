import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Props of {@link EmptyState}.
 */
export interface EmptyStateProps {
     /** Lucide line icon shown in a 40px tile. */
     icon?: ReactNode;
     /** Short title, e.g. "Nic na dziś". */
     title: ReactNode;
     /** One sentence: why it is empty and what to do next. */
     description?: ReactNode;
     /** At most one action, usually a {@link Button}. */
     action?: ReactNode;
     /** Extra classes. */
     className?: string;
}

/**
 * Empty state. Show it only when there really is no content.
 */
export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
     return (
          <div className={cn('flex flex-col items-center gap-2 px-6 py-12 text-center', className)}>
               {icon && (
                    <div className="mb-2 grid size-10 place-items-center rounded-lg bg-bg-hover text-fg-muted [&_svg]:size-5" aria-hidden>
                         {icon}
                    </div>
               )}
               <p className="text-heading text-fg">{title}</p>
               {description && <p className="mb-2 max-w-80 text-small text-fg-muted">{description}</p>}
               {action}
          </div>
     );
}
