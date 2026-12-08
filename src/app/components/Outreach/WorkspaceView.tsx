'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { SegmentedControl } from '@/components/ui';
import { useGetOutreachWorkspacesQuery } from '@/app/store/outreachApi';
import type { OutreachRole, OutreachWorkspace } from '@/app/types/outreachTypes';
import Loader from '@/app/components/Loader';
import { can } from './shared';
import MembersPanel from './MembersPanel';
import MailboxesPanel from './MailboxesPanel';
import SequencesPanel from './SequencesPanel';
import AuditPanel from './AuditPanel';
import SettingsPanel from './SettingsPanel';
import SuppressionsPanel from './SuppressionsPanel';
import NewsletterPanel from '@/app/components/Newsletter/NewsletterPanel';

/** A tab of a space and the weakest role that sees it. */
interface TabDef {
     id: string;
     label: string;
     min: OutreachRole;
     render: (ws: OutreachWorkspace) => ReactNode;
}

/** Tabs of a space, in display order. Later modules add theirs here. */
const TABS: TabDef[] = [
     { id: 'sequences', label: 'Sekwencje', min: 'viewer', render: (ws) => <SequencesPanel workspaceId={ws.id} role={ws.my_role} /> },
     { id: 'mailboxes', label: 'Skrzynki', min: 'viewer', render: (ws) => <MailboxesPanel workspaceId={ws.id} role={ws.my_role} /> },
     { id: 'newsletter', label: 'Newsletter', min: 'viewer', render: (ws) => <NewsletterPanel workspaceId={ws.id} role={ws.my_role} /> },
     { id: 'suppressions', label: 'Lista blokad', min: 'sender', render: (ws) => <SuppressionsPanel workspaceId={ws.id} role={ws.my_role} /> },
     { id: 'members', label: 'Członkowie', min: 'admin', render: (ws) => <MembersPanel workspaceId={ws.id} /> },
     { id: 'log', label: 'Historia zmian', min: 'admin', render: (ws) => <AuditPanel workspaceId={ws.id} /> },
     { id: 'settings', label: 'Ustawienia', min: 'admin', render: (ws) => <SettingsPanel workspace={ws} /> },
];

/**
 * One outreach space with its tabs; tabs the caller's role does not allow are hidden.
 *
 * @param props.workspaceId - Space id from the URL.
 */
export default function WorkspaceView({ workspaceId }: { workspaceId: string }) {
     const { data: workspaces = [], isLoading } = useGetOutreachWorkspacesQuery();
     const ws = workspaces.find((w) => w.id === workspaceId);
     const tabs = TABS.filter((tab) => can(ws?.my_role, tab.min));
     const searchParams = useSearchParams();
     const [tabId, setTabId] = useState<string | null>(searchParams.get('tab'));

     // Result of the Gmail OAuth round trip, passed back in the URL by the callback
     useEffect(() => {
          const result = searchParams.get('mailbox');
          if (!result) return;
          const message = searchParams.get('message');
          if (result === 'connected') toast.success('Skrzynka podłączona');
          else if (result === 'dns') toast.warning(`Skrzynka podłączona, ale nie wyśle maili: ${message ?? 'popraw DNS'}`);
          else toast.error(message || 'Nie udało się podłączyć skrzynki');
          window.history.replaceState(null, '', window.location.pathname);
     }, [searchParams]);

     if (isLoading) return <Loader />;
     if (!ws) {
          return (
               <p className="text-body text-fg-muted">
                    Nie ma takiej przestrzeni albo nie masz do niej dostępu. <Link href="/outreach" className="text-accent-text underline">Wróć do listy</Link>
               </p>
          );
     }

     const active = tabs.find((t) => t.id === tabId) ?? tabs[0];

     return (
          <div className="flex flex-col gap-6">
               <div className="flex flex-wrap items-center justify-between gap-3">
                    <Link href="/outreach" className="inline-flex items-center gap-1 text-small text-fg-muted hover:text-fg">
                         <ChevronLeft className="size-4" /> Wszystkie przestrzenie
                    </Link>
                    {tabs.length > 1 && (
                         <SegmentedControl aria-label="Sekcje przestrzeni" options={tabs.map((t) => ({ value: t.id, label: t.label }))} value={active.id} onChange={setTabId} />
                    )}
               </div>
               {active ? active.render(ws) : <p className="text-body text-fg-muted">Twoja rola nie daje tu dostępu do żadnej sekcji.</p>}
          </div>
     );
}
