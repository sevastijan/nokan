'use client';

import { useState } from 'react';
import { SegmentedControl } from '@/components/ui';
import type { OutreachWorkspace } from '@/app/types/outreachTypes';
import AuditPanel from './AuditPanel';
import MembersPanel from './MembersPanel';
import SettingsPanel from './SettingsPanel';
import { SETTINGS_SECTIONS, type SettingsSection } from './workspaceTabs';

/**
 * Settings tab of a space (admins): the space itself, its members and the
 * change history, one section at a time.
 *
 * @param props.workspace - The space.
 * @param props.initialSection - Section opened first, from the address.
 */
export default function WorkspaceSettings({ workspace, initialSection }: { workspace: OutreachWorkspace; initialSection: SettingsSection }) {
     const [section, setSection] = useState<SettingsSection>(initialSection);
     return (
          <div className="flex flex-col gap-6">
               <SegmentedControl aria-label="Sekcje ustawień" className="self-start" options={SETTINGS_SECTIONS.map((s) => ({ value: s.id, label: s.label }))} value={section} onChange={setSection} />
               {section === 'general' && <SettingsPanel workspace={workspace} />}
               {section === 'members' && <MembersPanel workspaceId={workspace.id} />}
               {section === 'log' && <AuditPanel workspaceId={workspace.id} />}
          </div>
     );
}
