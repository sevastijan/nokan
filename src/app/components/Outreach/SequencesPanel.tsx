'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ListOrdered, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Badge, Button, Dialog, EmptyState, Field, Input, Select } from '@/components/ui';
import { useCreateOutreachSequenceMutation, useGetOutreachSequencesQuery } from '@/app/store/outreachApi';
import type { OutreachRole, OutreachSequenceKind } from '@/app/types/outreachTypes';
import Loader from '@/app/components/Loader';
import { SEQUENCE_KIND, SEQUENCE_STATUS, can, errorText } from './shared';

/**
 * Sequences of a space with their enrollment numbers.
 *
 * @param props.workspaceId - Space.
 * @param props.role - Caller's role.
 */
export default function SequencesPanel({ workspaceId, role }: { workspaceId: string; role: OutreachRole }) {
     const { data: sequences = [], isLoading } = useGetOutreachSequencesQuery(workspaceId);
     const [open, setOpen] = useState(false);
     if (isLoading) return <Loader />;

     return (
          <section className="flex flex-col gap-4">
               <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-body text-fg-muted">Pierwszy mail pyta o zgodę na ofertę (art. 398 PKE). Oferta idzie osobną sekwencją, tylko do kontaktów ze zgodą.</p>
                    {can(role, 'sender') && (
                         <Button variant="primary" leadingIcon={<Plus />} onClick={() => setOpen(true)}>Nowa sekwencja</Button>
                    )}
               </div>
               {sequences.length === 0 ? (
                    <EmptyState icon={<ListOrdered />} title="Brak sekwencji" description="Sekwencja to mail i przypomnienia wysyłane po kolei, aż ktoś odpowie." />
               ) : (
                    <ul className="divide-y divide-border rounded-lg border border-border bg-bg-raised">
                         {sequences.map((s) => {
                              const e = s.enrollments;
                              const total = Object.values(e).reduce((a, b) => a + (b ?? 0), 0);
                              return (
                                   <li key={s.id}>
                                        <Link href={`/outreach/${workspaceId}/sequences/${s.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-bg-hover">
                                             <div className="min-w-0 flex-1">
                                                  <p className="truncate text-body text-fg">{s.name}</p>
                                                  <p className="text-small text-fg-muted">
                                                       {SEQUENCE_KIND[s.kind]} · {s.step_count} maili · {s.mailbox_ids.length} skrzynek
                                                  </p>
                                             </div>
                                             <span className="text-small tabular-nums text-fg-muted">
                                                  {total} odbiorców · {e.replied ?? 0} odpowiedzi · {e.unsubscribed ?? 0} wypisów
                                             </span>
                                             <Badge tone={SEQUENCE_STATUS[s.status].tone}>{SEQUENCE_STATUS[s.status].label}</Badge>
                                        </Link>
                                   </li>
                              );
                         })}
                    </ul>
               )}
               <CreateSequenceDialog workspaceId={workspaceId} open={open} onClose={() => setOpen(false)} />
          </section>
     );
}

/**
 * Dialog that creates a sequence and opens its editor.
 *
 * @param props.workspaceId - Space.
 * @param props.open - Shown.
 * @param props.onClose - Called when closed.
 */
function CreateSequenceDialog({ workspaceId, open, onClose }: { workspaceId: string; open: boolean; onClose: () => void }) {
     const router = useRouter();
     const [create, { isLoading }] = useCreateOutreachSequenceMutation();
     const [name, setName] = useState('');
     const [kind, setKind] = useState<OutreachSequenceKind>('consent_request');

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
               title="Nowa sekwencja"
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
