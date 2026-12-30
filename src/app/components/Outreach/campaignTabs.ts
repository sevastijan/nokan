/**
 * Tabs of the campaign view and its single primary action.
 *
 * The tab lives in the address (`?tab=maile`), so a refresh and a shared link
 * keep it. The primary action depends on the campaign status and the open tab.
 *
 * @module app/components/Outreach/campaignTabs
 */

import type { OutreachSequenceStatus } from '@/app/types/outreachTypes';

/** Tabs in the order of work. */
export const CAMPAIGN_TABS = [
     { id: 'odbiorcy', label: 'Odbiorcy' },
     { id: 'maile', label: 'Maile' },
     { id: 'wysylka', label: 'Wysyłka' },
     { id: 'wyniki', label: 'Wyniki' },
] as const;

/** Id of a campaign tab, as used in the address. */
export type CampaignTab = (typeof CAMPAIGN_TABS)[number]['id'];

/** Tab opened when the address names none or an unknown one. */
export const DEFAULT_CAMPAIGN_TAB: CampaignTab = 'odbiorcy';

/** The one primary button of the campaign view. */
export type CampaignPrimaryAction =
     | { kind: 'goto'; tab: CampaignTab; label: string }
     | {
            kind: 'status';
            status: 'active' | 'paused';
            label: string;
            success: string;
            /** Whether the click first asks for confirmation (the start of a draft). */
            confirm: boolean;
       };

/** What the campaign view does for a status action. */
export interface PrimaryActionHandlers {
     /** Opens the question before the start; changes nothing. */
     confirmStart: () => void;
     /** Changes the campaign status on the server. */
     setStatus: (status: 'active' | 'paused') => void;
}

/**
 * Reads the tab from the `tab` query parameter.
 *
 * @param value - Raw parameter value.
 * @returns A known tab; recipients for a missing or unknown value.
 */
export function parseCampaignTab(value: string | null | undefined): CampaignTab {
     return CAMPAIGN_TABS.find((t) => t.id === value)?.id ?? DEFAULT_CAMPAIGN_TAB;
}

/**
 * Address of a campaign tab.
 *
 * @param workspaceId - Space.
 * @param sequenceId - Campaign.
 * @param tab - Tab to open.
 * @returns Path with the tab in the query string.
 */
export function campaignTabHref(workspaceId: string, sequenceId: string, tab: CampaignTab): string {
     return `/outreach/${workspaceId}/sequences/${sequenceId}?tab=${tab}`;
}

/**
 * Chooses the primary action. A draft leads through the tabs and starts on the
 * last step, after a confirmation; a sending campaign can be paused and a
 * paused one resumed.
 *
 * @param status - Campaign status.
 * @param tab - Open tab.
 * @param canSend - Whether the caller may start and pause (sender or admin).
 * @returns The action, or null when the view has none.
 */
export function primaryAction(status: OutreachSequenceStatus, tab: CampaignTab, canSend: boolean): CampaignPrimaryAction | null {
     if (status === 'archived') return null;
     if (status === 'active') return canSend ? { kind: 'status', status: 'paused', label: 'Wstrzymaj', success: 'Wysyłka wstrzymana', confirm: false } : null;
     if (status === 'paused') return canSend ? { kind: 'status', status: 'active', label: 'Wznów wysyłkę', success: 'Wysyłka wznowiona', confirm: false } : null;
     if (tab === 'odbiorcy') return { kind: 'goto', tab: 'maile', label: 'Dalej: Maile' };
     if (tab === 'maile') return { kind: 'goto', tab: 'wysylka', label: 'Dalej: Wysyłka' };
     return canSend ? { kind: 'status', status: 'active', label: 'Uruchom wysyłkę', success: 'Wysyłka uruchomiona', confirm: true } : null;
}

/**
 * Runs a click on a status action. The start of a draft only opens the
 * question; the status changes when the question is confirmed (the dialog runs
 * the same action with `confirm: false`).
 *
 * @param action - Status action of the view.
 * @param handlers - What the view does.
 */
export function runPrimaryAction(action: Extract<CampaignPrimaryAction, { kind: 'status' }>, handlers: PrimaryActionHandlers): void {
     if (action.confirm) handlers.confirmStart();
     else handlers.setStatus(action.status);
}
