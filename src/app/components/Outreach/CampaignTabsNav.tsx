import type { ReactNode } from 'react';
import TabsNav, { type TabBadge } from './TabsNav';
import { CAMPAIGN_TABS, campaignTabHref, type CampaignTab } from './campaignTabs';

/** What a campaign tab shows next to its label. */
export type CampaignTabBadge = TabBadge;

/**
 * Tab bar of a campaign. Tabs are links, so the open tab is part of the address.
 *
 * @param props.workspaceId - Space.
 * @param props.sequenceId - Campaign.
 * @param props.active - Open tab.
 * @param props.badges - Counts, notes and warnings per tab.
 */
export default function CampaignTabsNav({ workspaceId, sequenceId, active, badges = {} }: { workspaceId: string; sequenceId: string; active: CampaignTab; badges?: Partial<Record<CampaignTab, CampaignTabBadge>> }): ReactNode {
     return <TabsNav label="Sekcje kampanii" active={active} items={CAMPAIGN_TABS.map((tab) => ({ id: tab.id, label: tab.label, href: campaignTabHref(workspaceId, sequenceId, tab.id), badge: badges[tab.id] }))} />;
}
