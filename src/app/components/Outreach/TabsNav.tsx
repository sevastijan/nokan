import Link from 'next/link';
import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';

/** What a tab shows next to its label. */
export interface TabBadge {
     /** Number after the label, e.g. recipients. */
     count?: number;
     /** Short note after the label, e.g. "po starcie". */
     note?: string;
     /** Note that asks for attention, e.g. "3 nowe"; shown on every screen width. */
     highlight?: string;
     /** Accessible text of a warning icon; no icon when empty. */
     warning?: string;
}

/** One tab of a {@link TabsNav}. */
export interface TabsNavItem {
     id: string;
     label: string;
     href: string;
     badge?: TabBadge;
}

/**
 * Underlined tab bar under the page header. Tabs are links, so the open tab is
 * part of the address.
 *
 * @param props.label - Accessible name of the bar.
 * @param props.items - Tabs in order.
 * @param props.active - Id of the open tab.
 * @param props.scroll - Tabs keep their width and the bar scrolls sideways on a narrow screen (for more than four tabs); otherwise they share the width.
 */
export default function TabsNav({ label, items, active, scroll = false }: { label: string; items: TabsNavItem[]; active: string; scroll?: boolean }): ReactNode {
     return (
          <nav aria-label={label} className={cn('flex h-11 shrink-0 gap-x-1 border-b border-border-subtle bg-bg-surface px-2 md:gap-x-6 md:px-6', scroll && 'gap-x-4 overflow-x-auto px-4')}>
               {items.map((tab) => {
                    const current = tab.id === active;
                    return (
                         <Link
                              key={tab.id}
                              href={tab.href}
                              aria-current={current ? 'page' : undefined}
                              className={cn(
                                   'inline-flex h-full items-center justify-center gap-2 whitespace-nowrap border-b-2 px-0.5 text-body font-medium transition-colors md:flex-none',
                                   scroll ? 'flex-none' : 'min-w-0 flex-1',
                                   'focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent',
                                   current ? 'border-accent text-fg' : 'border-transparent text-fg-muted hover:text-fg',
                              )}
                         >
                              {tab.label}
                              {tab.badge?.count !== undefined && <span className="hidden text-caption tabular-nums text-fg-muted sm:inline">{tab.badge.count}</span>}
                              {tab.badge?.highlight && <span className="text-caption font-normal text-accent-text">{tab.badge.highlight}</span>}
                              {tab.badge?.note && <span className="hidden text-caption font-normal text-fg-subtle sm:inline">{tab.badge.note}</span>}
                              {tab.badge?.warning && (
                                   <span role="img" aria-label={tab.badge.warning} title={tab.badge.warning} className="inline-flex text-warning">
                                        <AlertTriangle aria-hidden className="size-3.5" strokeWidth={1.75} />
                                   </span>
                              )}
                         </Link>
                    );
               })}
          </nav>
     );
}
