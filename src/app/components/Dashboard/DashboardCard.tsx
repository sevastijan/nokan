import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface DashboardCardProps {
     /** Card heading. */
     title: string;
     /** Number shown next to the heading. */
     count?: number;
     /** Action in the heading row (a link or a ghost button). */
     action?: ReactNode;
     children: ReactNode;
     className?: string;
}

/**
 * Surface card of the dashboard with a heading row.
 *
 * @param props - {@link DashboardCardProps}.
 * @returns The card section.
 */
export function DashboardCard({ title, count, action, children, className }: DashboardCardProps) {
     return (
          <section className={cn('flex flex-col rounded-lg border border-border-subtle bg-bg-surface', className)}>
               <header className="flex h-11 shrink-0 items-center gap-2 border-b border-border-subtle px-4">
                    <h2 className="text-body font-medium text-fg">{title}</h2>
                    {count !== undefined && <span className="text-caption text-fg-subtle tabular-nums">{count}</span>}
                    <span className="flex-1" />
                    {action}
               </header>
               {children}
          </section>
     );
}
