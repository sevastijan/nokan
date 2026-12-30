'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

/** One breadcrumb segment above the current page. */
export interface Crumb {
     /** Visible label. */
     label: ReactNode;
     /** Link target; omit for a plain label. */
     href?: string;
}

/**
 * Props of {@link PageHeader}.
 */
export interface PageHeaderProps {
     /** Current page title, the last breadcrumb, rendered as `heading`. */
     title: ReactNode;
     /** Parent breadcrumbs in `fg-subtle`. */
     crumbs?: Crumb[];
     /** Element right after the title, e.g. a view switch. */
     titleAddon?: ReactNode;
     /** Secondary actions (ghost buttons, a "more" menu). */
     actions?: ReactNode;
     /** The one primary action of the view. */
     primaryAction?: ReactNode;
     /** On a phone show only the title, without the parent breadcrumbs (for bars that also hold a badge and actions). */
     compactOnMobile?: boolean;
     /** Extra classes. */
     className?: string;
}

/**
 * The top bar of every screen without its own header: breadcrumb with title on the left, secondary actions
 * and one primary action on the right. Replaces "← Powrót" links and big in-content H1s.
 */
export function PageHeader({ title, crumbs = [], titleAddon, actions, primaryAction, compactOnMobile = false, className }: PageHeaderProps) {
     return (
          <header
               className={cn(
                    'sticky top-0 z-20 flex h-[calc(var(--topbar-h)+env(safe-area-inset-top))] shrink-0 items-center gap-3 bg-bg-app px-4 pt-[env(safe-area-inset-top)] md:px-6',
                    className,
               )}
          >
               <nav aria-label="Ścieżka" className="flex min-w-0 items-center gap-1.5 text-body text-fg-muted">
                    {crumbs.map((crumb, index) => (
                         <span key={index} className={cn('min-w-0 items-center gap-1.5', compactOnMobile ? 'hidden sm:flex' : 'flex')}>
                              {crumb.href ? (
                                   <Link href={crumb.href} className="truncate rounded-sm hover:text-fg">
                                        {crumb.label}
                                   </Link>
                              ) : (
                                   <span className="truncate">{crumb.label}</span>
                              )}
                              <ChevronRight aria-hidden className="size-3.5 shrink-0" strokeWidth={1.75} />
                         </span>
                    ))}
                    <h1 className={cn('truncate text-fg', crumbs.length ? 'text-heading' : 'text-title')} aria-current="page">
                         {title}
                    </h1>
               </nav>
               {titleAddon}
               <div className="flex-1" />
               {actions && <div className="flex items-center gap-1">{actions}</div>}
               {primaryAction}
          </header>
     );
}

/**
 * Props of {@link PageContainer}.
 */
export interface PageContainerProps {
     /** Page content. */
     children: ReactNode;
     /** `contained` centres content at `content-max` (lists, settings, Pulpit); `full` is edge to edge (Tablica, Kalendarz). */
     width?: 'contained' | 'full';
     /** Extra classes. */
     className?: string;
}

/**
 * Content area under the {@link PageHeader} with the design-system width rules and page padding.
 */
export function PageContainer({ children, width = 'contained', className }: PageContainerProps) {
     return <div className={cn('w-full px-4 pt-2 pb-8 md:px-6', width === 'contained' && 'mx-auto max-w-content', className)}>{children}</div>;
}
