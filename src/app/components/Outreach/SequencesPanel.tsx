'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ListOrdered } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Dialog, EmptyState, Field, Input, Select } from '@/components/ui';
import { cn } from '@/lib/utils';
import { useCreateOutreachSequenceMutation, useGetOutreachAttentionQuery, useGetOutreachSequencesQuery } from '@/app/store/outreachApi';
import type { OutreachRole, OutreachSequenceKind } from '@/app/types/outreachTypes';
import Loader from '@/app/components/Loader';
import { AttentionSection, CampaignsTable } from './CampaignsOverview';
import { CAMPAIGN_FILTERS, campaignFilterCounts, filterCampaigns, type CampaignFilter } from './campaignList';
import { SEQUENCE_KIND, can, errorText } from './shared';

/**
 * Start page of a space: the matters that wait for a person and the campaigns
 * with their numbers, filtered by state. Both are loaded afresh on every visit.
 *
 * @param props.workspaceId - Space.
 * @param props.role - Caller's role.
 * @param props.creating - Kind preselected in the open "new campaign" dialog; null when it is closed.
 * @param props.onCreatingChange - Opens the dialog with a kind, or closes it with null.
 */
export default function SequencesPanel({ workspaceId, role, creating, onCreatingChange }: { workspaceId: string; role: OutreachRole; creating: OutreachSequenceKind | null; onCreatingChange: (kind: OutreachSequenceKind | null) => void }) {
     const { data: sequences = [], isLoading } = useGetOutreachSequencesQuery(workspaceId, { refetchOnMountOrArgChange: true });
     const { data: attention = [] } = useGetOutreachAttentionQuery(workspaceId, { refetchOnMountOrArgChange: true });
     const [filter, setFilter] = useState<CampaignFilter>('all');
     if (isLoading) return <Loader />;
     const counts = campaignFilterCounts(sequences);
     const shown = filterCampaigns(sequences, filter);

     return (
          <div className="flex flex-col gap-6">
               <AttentionSection workspaceId={workspaceId} items={attention} canCreate={can(role, 'sender')} onCreateOffer={() => onCreatingChange('offer')} />
               {sequences.length === 0 ? (
                    <EmptyState icon={<ListOrdered />} title="Brak kampanii" description="Kampania to mail i przypomnienia wysyłane po kolei, aż ktoś odpowie. Pierwszy mail pyta o zgodę na ofertę (art. 398 PKE), oferta idzie osobną kampanią." />
               ) : (
                    <section className="rounded-lg border border-border bg-bg-raised">
                         <div role="group" aria-label="Filtr kampanii" className="flex gap-1 overflow-x-auto border-b border-border p-2">
                              {CAMPAIGN_FILTERS.map((f) => (
                                   <button
                                        key={f.id}
                                        type="button"
                                        aria-pressed={filter === f.id}
                                        onClick={() => setFilter(f.id)}
                                        className={cn(
                                             'inline-flex h-8 shrink-0 items-center gap-2 rounded-md px-2.5 text-body font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent',
                                             filter === f.id ? 'bg-bg-active text-fg' : 'text-fg-muted hover:bg-bg-hover hover:text-fg',
                                        )}
                                   >
                                        {f.label}
                                        <span className="text-caption tabular-nums text-fg-muted">{counts[f.id]}</span>
                                   </button>
                              ))}
                         </div>
                         {shown.length === 0 ? <p className="px-4 py-6 text-small text-fg-muted">Żadna kampania nie pasuje do tego filtra.</p> : <CampaignsTable workspaceId={workspaceId} sequences={shown} now={new Date()} />}
                    </section>
               )}
               <CreateSequenceDialog key={creating ?? 'closed'} workspaceId={workspaceId} initialKind={creating ?? 'consent_request'} open={creating !== null} onClose={() => onCreatingChange(null)} />
          </div>
     );
}

/**
 * Dialog that creates a sequence and opens its editor.
 *
 * @param props.workspaceId - Space.
 * @param props.initialKind - Kind chosen when the dialog opens.
 * @param props.open - Shown.
 * @param props.onClose - Called when closed.
 */
function CreateSequenceDialog({ workspaceId, initialKind, open, onClose }: { workspaceId: string; initialKind: OutreachSequenceKind; open: boolean; onClose: () => void }) {
     const router = useRouter();
     const [create, { isLoading }] = useCreateOutreachSequenceMutation();
     const [name, setName] = useState('');
     const [kind, setKind] = useState<OutreachSequenceKind>(initialKind);

     const submit = async () => {
          try {
               const { id } = await create({ workspaceId, name, kind }).unwrap();
               router.push(`/outreach/${workspaceId}/sequences/${id}`);
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     return (
          <Dialog
               open={open}
               onClose={onClose}
               title="Nowa kampania"
               footer={
                    <>
                         <Button onClick={onClose}>Anuluj</Button>
                         <Button variant="primary" onClick={submit} disabled={!name.trim() || isLoading}>Utwórz</Button>
                    </>
               }
          >
               <div className="flex flex-col gap-4">
                    <Field label="Nazwa" htmlFor="seq-name">
                         <Input id="seq-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="E3 sale weselne Małopolska" autoFocus />
                    </Field>
                    <Field label="Typ" htmlFor="seq-kind" help={kind === 'offer' ? 'Wyśle się tylko do kontaktów z zapisaną zgodą.' : 'Pierwszy kontakt: krótkie pytanie, czy można przesłać ofertę.'}>
                         <Select id="seq-kind" value={kind} onChange={(e) => setKind(e.target.value as OutreachSequenceKind)}>
                              <option value="consent_request">{SEQUENCE_KIND.consent_request}</option>
                              <option value="offer">{SEQUENCE_KIND.offer}</option>
                         </Select>
                    </Field>
               </div>
          </Dialog>
     );
}
