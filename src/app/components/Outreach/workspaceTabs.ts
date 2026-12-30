/**
 * Tabs of a space and the sections of its settings. The tab lives in the
 * address (`?tab=mailboxes`); members and the change history moved into the
 * settings, and their old addresses still lead there.
 *
 * @module app/components/Outreach/workspaceTabs
 */

import type { OutreachRole } from '@/app/types/outreachTypes';
import { can } from './shared';

/** Tabs in display order with the weakest role that sees each. */
export const WORKSPACE_TABS = [
     { id: 'sequences', label: 'Kampanie', min: 'viewer' },
     { id: 'replies', label: 'Odpowiedzi', min: 'viewer' },
     { id: 'mailboxes', label: 'Skrzynki', min: 'viewer' },
     { id: 'newsletter', label: 'Newsletter', min: 'viewer' },
     { id: 'suppressions', label: 'Lista blokad', min: 'sender' },
     { id: 'settings', label: 'Ustawienia', min: 'admin' },
] as const satisfies ReadonlyArray<{ id: string; label: string; min: OutreachRole }>;

/** Id of a space tab, as used in the address. */
export type WorkspaceTab = (typeof WORKSPACE_TABS)[number]['id'];

/** Sections of the settings tab; all of them are for admins, like the tab. */
export const SETTINGS_SECTIONS = [
     { id: 'general', label: 'Przestrzeń' },
     { id: 'members', label: 'Członkowie' },
     { id: 'log', label: 'Historia zmian' },
] as const;

/** Id of a settings section. */
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]['id'];

/**
 * @param role - Caller's role in the space.
 * @returns Tabs the role may open.
 */
export function visibleWorkspaceTabs(role: OutreachRole | undefined): Array<(typeof WORKSPACE_TABS)[number]> {
     return WORKSPACE_TABS.filter((tab) => can(role, tab.min));
}

/**
 * Reads the tab and the settings section from the address. The former
 * `?tab=members` and `?tab=log` open those sections of the settings.
 *
 * @param tab - Raw `tab` parameter.
 * @param section - Raw `section` parameter.
 * @returns The tab (null for a missing or unknown one) and the settings section.
 */
export function parseWorkspaceTab(tab: string | null | undefined, section?: string | null): { tab: WorkspaceTab | null; section: SettingsSection } {
     if (tab === 'members' || tab === 'log') return { tab: 'settings', section: tab };
     return { tab: WORKSPACE_TABS.find((t) => t.id === tab)?.id ?? null, section: SETTINGS_SECTIONS.find((s) => s.id === section)?.id ?? 'general' };
}

/**
 * @param workspaceId - Space.
 * @param tab - Tab to open.
 * @returns Address of the tab.
 */
export function workspaceTabHref(workspaceId: string, tab: WorkspaceTab): string {
     return `/outreach/${workspaceId}?tab=${tab}`;
}
