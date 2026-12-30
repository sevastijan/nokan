'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Archive, ChevronRight, MoreHorizontal, Pause, Play, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge, Button, IconButton, buttonVariants } from '@/components/ui';
import { PageContainer, usePageHeader } from '@/components/layout';
import { useDeleteOutreachSequenceMutation, useGetOutreachEnrollmentsQuery, useGetOutreachSequenceQuery, useGetOutreachWorkspacesQuery, useSetOutreachSequenceStatusMutation } from '@/app/store/outreachApi';
import type { OutreachSequence, OutreachWorkspace } from '@/app/types/outreachTypes';
import Loader from '@/app/components/Loader';
import ActionMenu, { type ActionMenuItem } from './ActionMenu';
import CampaignTabsNav, { type CampaignTabBadge } from './CampaignTabsNav';
import RecipientsTab from './RecipientsTab';
import ResultsTab from './ResultsTab';
import MailsTab from './MailsTab';
import { SettingsSection } from './SequenceEditor';
import { campaignTabHref, parseCampaignTab, primaryAction, type CampaignTab } from './campaignTabs';
import { annotateRecipients, filterCounts } from './recipientFields';
import { saveStateLabel, type MailsSaveState } from './mailsAutosave';
import { useMailsDraft } from './useMailsDraft';
import { SEQUENCE_STATUS, can, errorText } from './shared';

/**
 * One campaign in four tabs: recipients, mails, sending and results. The open
 * tab is the `tab` query parameter. Name, status and the single primary action
 * stay in the top bar on every tab.
 *
 * @param props.workspaceId - Space.
 * @param props.sequenceId - Campaign.
 */
export default function CampaignView({ workspaceId, sequenceId }: { workspaceId: string; sequenceId: string }) {
     const tab = parseCampaignTab(useSearchParams().get('tab'));
     const { data: workspaces = [] } = useGetOutreachWorkspacesQuery();
     const workspace = workspaces.find((w) => w.id === workspaceId);
     const { data: seq } = useGetOutreachSequenceQuery(sequenceId);
     const { data: recipients = [] } = useGetOutreachEnrollmentsQuery(sequenceId);
     const canSend = can(workspace?.my_role, 'sender');
     const mails = useMailsDraft(seq, recipients, workspaceId);

     useCampaignHeader(workspace, seq, tab, canSend, mails.state);

     if (!seq) return <Loader />;
     const editable = canSend && seq.status !== 'archived';
     // Mails save themselves while they are typed, so a campaign that is sending is paused first
     const mailsEditable = editable && seq.status !== 'active';
     const missing = filterCounts(annotateRecipients(seq.steps, recipients)).missing;
     const badges: Partial<Record<CampaignTab, CampaignTabBadge>> = {
          odbiorcy: { count: recipients.length, warning: missing > 0 ? `${missing} do uzupełnienia` : undefined },
          maile: { count: mails.drafts.length || seq.steps.length },
          wysylka: { warning: seq.mailbox_ids.length === 0 ? 'Brak skrzynki w puli' : undefined },
          wyniki: { note: seq.status === 'draft' ? 'po starcie' : undefined },
     };

     return (
          <div className="flex min-h-0 flex-1 flex-col">
               <CampaignTabsNav workspaceId={workspaceId} sequenceId={sequenceId} active={tab} badges={badges} />
               {tab === 'odbiorcy' && <RecipientsTab workspaceId={workspaceId} sequence={seq} editable={editable} />}
               {tab === 'maile' && (
                    <MailsTab sequence={seq} recipients={recipients} mails={mails} editable={mailsEditable} canSend={canSend} lockedReason={editable && !mailsEditable ? 'Kampania teraz wysyła. Wstrzymaj ją, żeby zmienić maile.' : null} />
               )}
               {tab === 'wysylka' && <PageContainer><SettingsSection seq={seq} workspaceId={workspaceId} editable={editable} /></PageContainer>}
               {tab === 'wyniki' && <PageContainer><ResultsTab sequence={seq} editable={editable} /></PageContainer>}
          </div>
     );
}

/**
 * Puts the campaign into the shell's top bar: breadcrumbs, name, status badge,
 * the "more" menu (archive, delete) and the one primary action of the view.
 *
 * @param workspace - Space, once loaded.
 * @param seq - Campaign, once loaded.
 * @param tab - Open tab.
 * @param canSend - Whether the caller is a sender or admin.
 * @param saveState - What happened to the mails being edited, shown next to the menu.
 */
function useCampaignHeader(workspace: OutreachWorkspace | undefined, seq: OutreachSequence | undefined, tab: CampaignTab, canSend: boolean, saveState: MailsSaveState): void {
     const router = useRouter();
     const [setStatus, { isLoading }] = useSetOutreachSequenceStatusMutation();
     const [remove] = useDeleteOutreachSequenceMutation();
     const listHref = `/outreach/${workspace?.id ?? ''}?tab=sequences`;

     /** @param action - Server call. @param ok - Toast on success. @returns Whether it succeeded. */
     const run = async (action: () => Promise<unknown>, ok: string): Promise<boolean> => {
          try {
               await action();
               toast.success(ok);
               return true;
          } catch (err) {
               toast.error(errorText(err, 'Nie udało się'));
               return false;
          }
     };

     const action = seq ? primaryAction(seq.status, tab, canSend) : null;
     const menu: ActionMenuItem[] = [];
     if (seq && workspace && canSend && seq.status !== 'archived') {
          menu.push({ label: 'Archiwizuj', icon: <Archive />, onSelect: () => void run(() => setStatus({ id: seq.id, workspaceId: workspace.id, status: 'archived' }).unwrap(), 'Zarchiwizowano') });
          if (seq.status === 'draft') {
               menu.push({ label: 'Usuń kampanię', icon: <Trash2 />, danger: true, onSelect: async () => (await run(() => remove({ id: seq.id, workspaceId: workspace.id }).unwrap(), 'Usunięto')) && router.replace(listHref) });
          }
     }

     usePageHeader(
          {
               title: seq?.name ?? 'Kampania',
               compactOnMobile: true,
               crumbs: [{ label: 'Mailing', href: '/outreach' }, ...(workspace ? [{ label: workspace.name, href: listHref }] : [])],
               titleAddon: seq && <Badge tone={SEQUENCE_STATUS[seq.status].tone}>{SEQUENCE_STATUS[seq.status].label}</Badge>,
               actions: (
                    <>
                         {saveState !== 'idle' && (
                              <span role="status" className={saveState === 'error' || saveState === 'invalid' ? 'text-caption text-danger' : 'text-caption text-fg-subtle'}>
                                   {saveStateLabel(saveState)}
                              </span>
                         )}
                         {menu.length > 0 && <ActionMenu trigger={<IconButton aria-label="Więcej: archiwizuj, usuń" icon={<MoreHorizontal />} />} items={menu} />}
                    </>
               ),
               primaryAction:
                    seq && workspace && action ? (
                         action.kind === 'goto' ? (
                              <Link href={campaignTabHref(workspace.id, seq.id, action.tab)} className={buttonVariants({ variant: 'primary' })}>
                                   {action.label}
                                   <ChevronRight aria-hidden />
                              </Link>
                         ) : (
                              <Button variant="primary" leadingIcon={action.status === 'paused' ? <Pause /> : <Play />} disabled={isLoading} onClick={() => void run(() => setStatus({ id: seq.id, workspaceId: workspace.id, status: action.status }).unwrap(), action.success)}>
                                   {action.label}
                              </Button>
                         )
                    ) : undefined,
          },
          [seq?.id, seq?.name, seq?.status, workspace?.id, workspace?.name, tab, canSend, isLoading, saveState],
     );
}
