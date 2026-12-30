'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Archive, ChevronRight, MoreHorizontal, Pause, Play, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge, Button, Dialog, IconButton, buttonVariants } from '@/components/ui';
import { PageContainer, usePageHeader } from '@/components/layout';
import { useDeleteOutreachSequenceMutation, useGetOutreachEnrollmentsQuery, useGetOutreachSendReadinessQuery, useGetOutreachSequenceQuery, useGetOutreachWorkspacesQuery, useSetOutreachSequenceStatusMutation } from '@/app/store/outreachApi';
import type { OutreachSendReadiness, OutreachSequence, OutreachWorkspace } from '@/app/types/outreachTypes';
import Loader from '@/app/components/Loader';
import ActionMenu, { type ActionMenuItem } from './ActionMenu';
import CampaignTabsNav, { type CampaignTabBadge } from './CampaignTabsNav';
import RecipientsTab from './RecipientsTab';
import ResultsTab from './ResultsTab';
import MailsTab from './MailsTab';
import SendingTab from './SendingTab';
import { campaignTabHref, parseCampaignTab, primaryAction, runPrimaryAction, type CampaignTab } from './campaignTabs';
import { annotateRecipients, filterCounts } from './recipientFields';
import { saveStateLabel, type MailsSaveState } from './mailsAutosave';
import { blockers, buildChecklist, canStart, checklistSummary, openCount, startConfirmation, type ChecklistItem } from './sendChecklist';
import { useMailsDraft } from './useMailsDraft';
import { SEQUENCE_STATUS, can, errorText } from './shared';

/**
 * One campaign in four tabs: recipients, mails, sending and results. The open
 * tab is the `tab` query parameter. Name, status and the single primary action
 * stay in the top bar on every tab. Starting a draft asks for confirmation.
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
     const { data: readiness, isError: readinessFailed, isFetching: readinessFetching, refetch: refetchReadiness } = useGetOutreachSendReadinessQuery({ sequenceId, workspaceId });
     const canSend = can(workspace?.my_role, 'sender');
     const [confirmOpen, setConfirmOpen] = useState(false);
     const mails = useMailsDraft(seq, recipients, workspaceId);

     const start = useCampaignHeader(workspace, seq, tab, canSend, mails.state, () => setConfirmOpen(true));

     // The question shows the plan as of the click, not as of the page load
     useEffect(() => {
          if (confirmOpen) void refetchReadiness();
     }, [confirmOpen, refetchReadiness]);

     if (!seq) return <Loader />;
     const editable = canSend && seq.status !== 'archived';
     // Mails save themselves while they are typed, so a campaign that is sending is paused first
     const mailsEditable = editable && seq.status !== 'active';
     const missing = filterCounts(annotateRecipients(seq.steps, recipients)).missing;
     const checklist = readiness ? buildChecklist({ workspaceId, sequenceId, steps: seq.steps.length, missing, admin: can(workspace?.my_role, 'admin'), readiness }) : undefined;
     // A draft shows everything left to check; a started campaign only what stops it from sending
     const sendingWarning = checklist ? (seq.status === 'draft' ? (openCount(checklist) > 0 ? checklistSummary(checklist) : undefined) : blockers(checklist)[0]) : seq.mailbox_ids.length === 0 ? 'Brak skrzynki w puli' : undefined;
     const badges: Partial<Record<CampaignTab, CampaignTabBadge>> = {
          odbiorcy: { count: recipients.length, warning: missing > 0 ? `${missing} do uzupełnienia` : undefined },
          maile: { count: mails.drafts.length || seq.steps.length },
          wysylka: { warning: sendingWarning },
          wyniki: { note: seq.status === 'draft' ? 'po starcie' : undefined },
     };

     return (
          <div className="flex min-h-0 flex-1 flex-col">
               <CampaignTabsNav workspaceId={workspaceId} sequenceId={sequenceId} active={tab} badges={badges} />
               {tab === 'odbiorcy' && <RecipientsTab workspaceId={workspaceId} sequence={seq} editable={editable} />}
               {tab === 'maile' && (
                    <MailsTab sequence={seq} recipients={recipients} mails={mails} editable={mailsEditable} canSend={canSend} lockedReason={editable && !mailsEditable ? 'Kampania teraz wysyła. Wstrzymaj ją, żeby zmienić maile.' : null} />
               )}
               {tab === 'wysylka' && <PageContainer><SendingTab seq={seq} workspaceId={workspaceId} editable={editable} admin={can(workspace?.my_role, 'admin')} items={checklist} readiness={readiness} failed={readinessFailed} onRetry={() => void refetchReadiness()} /></PageContainer>}
               {tab === 'wyniki' && <PageContainer><ResultsTab sequence={seq} editable={editable} /></PageContainer>}
               <StartDialog open={confirmOpen} readiness={readiness} checklist={checklist} loading={readinessFetching} onClose={() => setConfirmOpen(false)} onConfirm={() => (setConfirmOpen(false), start())} />
          </div>
     );
}

/**
 * Question asked before a draft starts: how many recipients get mails and when
 * the first and the last one go. Nothing changes until it is confirmed.
 *
 * @param props.open - Whether the dialog is open.
 * @param props.readiness - Readiness with the plan, once loaded.
 * @param props.checklist - Checklist; a blocker disables the confirmation.
 * @param props.loading - Whether the readiness is being loaded; the confirmation waits for it.
 * @param props.onClose - Closes without starting.
 * @param props.onConfirm - Starts the campaign.
 */
function StartDialog({ open, readiness, checklist, loading, onClose, onConfirm }: { open: boolean; readiness: OutreachSendReadiness | undefined; checklist: ChecklistItem[] | undefined; loading: boolean; onClose: () => void; onConfirm: () => void }) {
     const text = startConfirmation(readiness);
     const stopping = checklist ? blockers(checklist) : [];
     const warnings = (checklist ?? []).filter((i) => i.state === 'warning');
     return (
          <Dialog
               open={open}
               onClose={onClose}
               size="confirm"
               title={text.title}
               footer={
                    <>
                         <Button onClick={onClose}>Anuluj</Button>
                         <Button variant="primary" leadingIcon={<Play />} disabled={loading || !checklist || !canStart(checklist)} onClick={onConfirm}>
                              Uruchom wysyłkę
                         </Button>
                    </>
               }
          >
               {stopping.length > 0 ? (
                    <div className="flex flex-col gap-1 text-body text-fg">
                         <p>Wysyłka nie ruszy, dopóki:</p>
                         <ul className="list-disc pl-5 text-danger">
                              {stopping.map((title) => (
                                   <li key={title}>{title}</li>
                              ))}
                         </ul>
                    </div>
               ) : (
                    <>
                         <p className="text-body text-fg">{text.body}</p>
                         {warnings.length > 0 && (
                              <ul className="list-disc pl-5 text-small text-warning">
                                   {warnings.map((w) => (
                                        <li key={w.id}>{w.title}</li>
                                   ))}
                              </ul>
                         )}
                         <p className="text-small text-fg-muted">Wysyłkę wstrzymasz w każdej chwili.</p>
                    </>
               )}
          </Dialog>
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
 * @param confirmStart - Opens the question asked before a draft starts.
 * @returns Starts the campaign; called once the question is confirmed.
 */
function useCampaignHeader(workspace: OutreachWorkspace | undefined, seq: OutreachSequence | undefined, tab: CampaignTab, canSend: boolean, saveState: MailsSaveState, confirmStart: () => void): () => void {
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
     /** @param status - New status. @param ok - Toast on success. */
     const changeStatus = (status: 'active' | 'paused', ok: string) => {
          if (seq && workspace) void run(() => setStatus({ id: seq.id, workspaceId: workspace.id, status }).unwrap(), ok);
     };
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
                              <Button variant="primary" leadingIcon={action.status === 'paused' ? <Pause /> : <Play />} disabled={isLoading} onClick={() => runPrimaryAction(action, { confirmStart, setStatus: (status) => changeStatus(status, action.success) })}>
                                   {action.label}
                              </Button>
                         )
                    ) : undefined,
          },
          [seq?.id, seq?.name, seq?.status, workspace?.id, workspace?.name, tab, canSend, isLoading, saveState],
     );

     return () => changeStatus('active', 'Wysyłka uruchomiona');
}
