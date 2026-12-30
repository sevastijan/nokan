/**
 * Start page of a space: the state and filters of the campaign table and the
 * "Czeka na Ciebie" matters. Pure.
 *
 * @module app/components/Outreach/campaignList
 */

import type { OutreachAttentionItem, OutreachSequenceSummary } from '@/app/types/outreachTypes';
import { campaignTabHref } from './campaignTabs';
import { repliesHref } from './repliesView';
import { plural } from './sendChecklist';

/** State of a campaign as the table shows it. */
export type CampaignListState = 'draft' | 'sending' | 'paused' | 'finished' | 'archived';

/** Label and badge tone of each state. */
export const CAMPAIGN_LIST_STATE: Record<CampaignListState, { label: string; tone: 'accent' | 'warning' | 'neutral' | 'outline' }> = {
     draft: { label: 'szkic', tone: 'outline' },
     sending: { label: 'wysyła', tone: 'accent' },
     paused: { label: 'wstrzymana', tone: 'warning' },
     finished: { label: 'zakończona', tone: 'neutral' },
     archived: { label: 'archiwum', tone: 'neutral' },
};

/**
 * A started campaign is finished once it has recipients and none of them
 * waits for a mail any more.
 *
 * @param seq - Campaign.
 * @returns Its state in the table.
 */
export function campaignListState(seq: Pick<OutreachSequenceSummary, 'status' | 'results'>): CampaignListState {
     if (seq.status === 'archived' || seq.status === 'draft') return seq.status;
     if (seq.results.total > 0 && seq.results.waiting === 0) return 'finished';
     return seq.status === 'active' ? 'sending' : 'paused';
}

/** Filter of the campaign table. */
export type CampaignFilter = 'all' | 'sending' | 'drafts' | 'finished';

/** Filters in display order. */
export const CAMPAIGN_FILTERS: Array<{ id: CampaignFilter; label: string }> = [
     { id: 'all', label: 'Wszystkie' },
     { id: 'sending', label: 'Wysyła' },
     { id: 'drafts', label: 'Szkice' },
     { id: 'finished', label: 'Zakończone' },
];

/** States under each filter; a paused campaign is still in progress, an archived one is over. */
const FILTER_STATES: Record<Exclude<CampaignFilter, 'all'>, CampaignListState[]> = {
     sending: ['sending', 'paused'],
     drafts: ['draft'],
     finished: ['finished', 'archived'],
};

/**
 * @param sequences - Campaigns of the space.
 * @param filter - Chosen filter.
 * @returns Campaigns under the filter, in the given order.
 */
export function filterCampaigns<T extends Pick<OutreachSequenceSummary, 'status' | 'results'>>(sequences: T[], filter: CampaignFilter): T[] {
     if (filter === 'all') return sequences;
     return sequences.filter((s) => FILTER_STATES[filter].includes(campaignListState(s)));
}

/**
 * @param sequences - Campaigns of the space.
 * @returns Number of campaigns under each filter.
 */
export function campaignFilterCounts(sequences: Array<Pick<OutreachSequenceSummary, 'status' | 'results'>>): Record<CampaignFilter, number> {
     return Object.fromEntries(CAMPAIGN_FILTERS.map((f) => [f.id, filterCampaigns(sequences, f.id).length])) as Record<CampaignFilter, number>;
}

/** A matter as a row of "Czeka na Ciebie": what waits and the one button that leads to it. */
export interface AttentionView {
     id: string;
     icon: 'reply' | 'offer' | 'warning';
     text: string;
     label: string;
     /** Where the button leads; null when it opens the new offer campaign dialog instead. */
     href: string | null;
}

/**
 * Words a matter and points its button at the place where it is handled.
 *
 * @param item - Matter from the server.
 * @param workspaceId - Space.
 * @returns Row of the section.
 */
export function attentionView(item: OutreachAttentionItem, workspaceId: string): AttentionView {
     if (item.kind === 'replies') {
          return { id: 'replies', icon: 'reply', text: `${item.count} ${plural(item.count, 'odpowiedź', 'odpowiedzi', 'odpowiedzi')} do obsłużenia`, label: 'Otwórz', href: repliesHref(workspaceId) };
     }
     if (item.kind === 'offer') {
          const text = `${item.count} ${plural(item.count, 'firma ze zgodą czeka', 'firmy ze zgodą czekają', 'firm ze zgodą czeka')} na ofertę`;
          return item.sequence_id ? { id: 'offer', icon: 'offer', text, label: 'Dokończ', href: campaignTabHref(workspaceId, item.sequence_id, 'odbiorcy') } : { id: 'offer', icon: 'offer', text, label: 'Utwórz ofertę', href: null };
     }
     return { id: `dkim:${item.domain}`, icon: 'warning', text: `${item.domain} bez klucza DKIM`, label: 'Popraw', href: `/outreach/${workspaceId}?tab=mailboxes` };
}
