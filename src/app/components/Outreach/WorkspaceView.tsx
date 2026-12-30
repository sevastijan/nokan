'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui';
import { PageContainer, usePageHeader } from '@/components/layout';
import { useGetOutreachWorkspacesQuery } from '@/app/store/outreachApi';
import type { OutreachSequenceKind } from '@/app/types/outreachTypes';
import Loader from '@/app/components/Loader';
import { can } from './shared';
import MailboxesPanel from './MailboxesPanel';
import RepliesTab from './RepliesTab';
import { newRepliesNote } from './repliesView';
import SequencesPanel from './SequencesPanel';
import SuppressionsPanel from './SuppressionsPanel';
import TabsNav, { type TabBadge } from './TabsNav';
import WorkspaceSettings from './WorkspaceSettings';
import NewsletterPanel from '@/app/components/Newsletter/NewsletterPanel';
import { parseWorkspaceTab, visibleWorkspaceTabs, workspaceTabHref } from './workspaceTabs';

/**
 * One mailing space. Its tabs are links (`?tab=`), and tabs the caller's role
 * does not allow are hidden. It opens on the campaigns: what waits for a
 * person and how every campaign is doing; the replies tab is the inbox of
 * answers to handle. Members and the change history are
 * sections of the settings; their old addresses lead there.
 *
 * @param props.workspaceId - Space id from the URL.
 */
export default function WorkspaceView({ workspaceId }: { workspaceId: string }) {
     const { data: workspaces = [], isLoading } = useGetOutreachWorkspacesQuery();
     const ws = workspaces.find((w) => w.id === workspaceId);
     const tabs = visibleWorkspaceTabs(ws?.my_role);
     const searchParams = useSearchParams();
     const parsed = parseWorkspaceTab(searchParams.get('tab'), searchParams.get('section'));
     const active = tabs.find((t) => t.id === parsed.tab) ?? tabs[0];
     const [creating, setCreating] = useState<OutreachSequenceKind | null>(null);
     const canCreate = can(ws?.my_role, 'sender') && active?.id === 'sequences';

     // Result of the Gmail OAuth round trip, passed back in the URL by the callback
     useEffect(() => {
          const result = searchParams.get('mailbox');
          if (!result) return;
          const message = searchParams.get('message');
          if (result === 'connected') toast.success('Skrzynka podłączona');
          else if (result === 'dns') toast.warning(`Skrzynka podłączona, ale nie wyśle maili: ${message ?? 'popraw DNS'}`);
          else toast.error(message || 'Nie udało się podłączyć skrzynki');
          // The result is shown once; the open tab stays in the address
          const tab = searchParams.get('tab');
          window.history.replaceState(null, '', tab ? `${window.location.pathname}?tab=${encodeURIComponent(tab)}` : window.location.pathname);
     }, [searchParams]);

     usePageHeader(
          {
               title: ws?.name ?? 'Przestrzeń',
               crumbs: [{ label: 'Mailing', href: '/outreach' }],
               primaryAction: canCreate ? (
                    <Button variant="primary" leadingIcon={<Plus />} onClick={() => setCreating('consent_request')}>
                         Nowa kampania
                    </Button>
               ) : undefined,
          },
          [ws?.name, canCreate],
     );

     if (isLoading) return <Loader />;
     if (!ws) {
          return (
               <PageContainer>
                    <p className="text-body text-fg-muted">
                         Nie ma takiej przestrzeni albo nie masz do niej dostępu. <Link href="/outreach" className="text-accent-text underline">Wróć do listy</Link>
                    </p>
               </PageContainer>
          );
     }

     let content: ReactNode = <p className="text-body text-fg-muted">Twoja rola nie daje tu dostępu do żadnej sekcji.</p>;
     if (active?.id === 'sequences') content = <SequencesPanel workspaceId={ws.id} role={ws.my_role} creating={creating} onCreatingChange={setCreating} />;
     else if (active?.id === 'mailboxes') content = <MailboxesPanel workspaceId={ws.id} role={ws.my_role} />;
     else if (active?.id === 'newsletter') content = <NewsletterPanel workspaceId={ws.id} role={ws.my_role} />;
     else if (active?.id === 'suppressions') content = <SuppressionsPanel workspaceId={ws.id} role={ws.my_role} />;
     else if (active?.id === 'settings') content = <WorkspaceSettings key={parsed.section} workspace={ws} initialSection={parsed.section} />;

     const badges: Partial<Record<string, TabBadge>> = { sequences: { count: ws.sequence_count }, replies: { highlight: newRepliesNote(ws.reply_count) } };
     return (
          <div className="flex min-h-0 flex-1 flex-col">
               {tabs.length > 1 && <TabsNav label="Sekcje przestrzeni" scroll active={active.id} items={tabs.map((t) => ({ id: t.id, label: t.label, href: workspaceTabHref(ws.id, t.id), badge: badges[t.id] }))} />}
               {/* The replies tab fills the page edge to edge: a list and a conversation side by side */}
               {active?.id === 'replies' ? <RepliesTab workspaceId={ws.id} role={ws.my_role} /> : <PageContainer>{content}</PageContainer>}
          </div>
     );
}
