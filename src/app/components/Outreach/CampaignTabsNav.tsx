import Link from 'next/link';
import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { CAMPAIGN_TABS, campaignTabHref, type CampaignTab } from './campaignTabs';

/** What a tab shows next to its label. */
export interface CampaignTabBadge {
     /** Number after the label, e.g. recipients. */
     count?: number;
     /** Short note after the label, e.g. "po starcie". */
     note?: string;
     /** Accessible text of a warning icon; no icon when empty. */
     warning?: string;
}

/**
 * Tab bar of a campaign. Tabs are links, so the open tab is part of the address.
 *
 * @param props.workspaceId - Space.
 * @param props.sequenceId - Campaign.
 * @param props.active - Open tab.
 * @param props.badges - Counts, notes and warnings per tab.
 */
export default function CampaignTabsNav({ workspaceId, sequenceId, active, badges = {} }: { workspaceId: string; sequenceId: string; active: CampaignTab; badges?: Partial<Record<CampaignTab, CampaignTabBadge>> }): ReactNode {
     return (
          <nav aria-label="Sekcje kampanii" className="flex h-11 shrink-0 gap-x-1 border-b border-border-subtle bg-bg-surface px-2 md:gap-x-6 md:px-6">
               {CAMPAIGN_TABS.map((tab) => {
                    const badge = badges[tab.id];
                    const current = tab.id === active;
                    return (
                         <Link
                              key={tab.id}
                              href={campaignTabHref(workspaceId, sequenceId, tab.id)}
                              aria-current={current ? 'page' : undefined}
                              className={cn(
                                   'inline-flex h-full min-w-0 flex-1 items-center justify-center gap-2 whitespace-nowrap border-b-2 px-0.5 text-body font-medium transition-colors md:flex-none',
                                   'focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent',
                                   current ? 'border-accent text-fg' : 'border-transparent text-fg-muted hover:text-fg',
                              )}
                         >
                              {tab.label}
                              {badge?.count !== undefined && <span className="hidden text-caption tabular-nums text-fg-muted sm:inline">{badge.count}</span>}
                              {badge?.note && <span className="hidden text-caption font-normal text-fg-subtle sm:inline">{badge.note}</span>}
                              {badge?.warning && (
                                   <span role="img" aria-label={badge.warning} title={badge.warning} className="inline-flex text-warning">
                                        <AlertTriangle aria-hidden className="size-3.5" strokeWidth={1.75} />
                                   </span>
                              )}
                         </Link>
                    );
               })}
          </nav>
     );
}
