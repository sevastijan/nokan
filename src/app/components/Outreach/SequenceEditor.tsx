'use client';

import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Badge, Button, Field, Input, Select } from '@/components/ui';
import { useGetOutreachMailboxesQuery, useUpdateOutreachSequenceMutation } from '@/app/store/outreachApi';
import type { OutreachSequence, OutreachSequenceKind } from '@/app/types/outreachTypes';
import { SEQUENCE_KIND, errorText } from './shared';

/**
 * Card with a heading, used for the editor's sections.
 *
 * @param props.title - Heading.
 * @param props.children - Content.
 * @param props.actions - Optional buttons on the right.
 */
function Panel({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
     return (
          <section className="rounded-lg border border-border bg-bg-raised">
               <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
                    <h2 className="text-body font-medium text-fg">{title}</h2>
                    {actions}
               </div>
               <div className="p-4">{children}</div>
          </section>
     );
}

/**
 * Name, kind, spacing between e-mails and the mailbox pool.
 *
 * @param props.seq - Sequence.
 * @param props.workspaceId - Space.
 * @param props.editable - Caller may change it.
 */
export function SettingsSection({ seq, workspaceId, editable }: { seq: OutreachSequence; workspaceId: string; editable: boolean }) {
     const { data: mailboxes = [] } = useGetOutreachMailboxesQuery(workspaceId);
     const [update, { isLoading }] = useUpdateOutreachSequenceMutation();
     const [name, setName] = useState(seq.name);
     const [kind, setKind] = useState<OutreachSequenceKind>(seq.kind);
     const [minGap, setMinGap] = useState(String(Math.round(seq.min_gap_seconds / 60)));
     const [maxGap, setMaxGap] = useState(String(Math.round(seq.max_gap_seconds / 60)));
     const [pool, setPool] = useState<string[]>(seq.mailbox_ids);

     const save = async () => {
          try {
               await update({ id: seq.id, workspaceId, data: { name, kind, min_gap_seconds: Number(minGap) * 60, max_gap_seconds: Number(maxGap) * 60, mailbox_ids: pool } }).unwrap();
               toast.success('Zapisano');
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     return (
          <Panel title="Ustawienia" actions={editable && <Button size="sm" onClick={save} disabled={isLoading}>Zapisz ustawienia</Button>}>
               <fieldset disabled={!editable} className="grid gap-4 md:grid-cols-2">
                    <Field label="Nazwa" htmlFor="se-name">
                         <Input id="se-name" value={name} onChange={(e) => setName(e.target.value)} />
                    </Field>
                    <Field label="Typ" htmlFor="se-kind">
                         <Select id="se-kind" value={kind} onChange={(e) => setKind(e.target.value as OutreachSequenceKind)}>
                              <option value="consent_request">{SEQUENCE_KIND.consent_request}</option>
                              <option value="offer">{SEQUENCE_KIND.offer}</option>
                         </Select>
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                         <Field label="Odstęp od (min)" htmlFor="se-min" help="Losowy odstęp między mailami">
                              <Input id="se-min" type="number" min={1} max={60} value={minGap} onChange={(e) => setMinGap(e.target.value)} />
                         </Field>
                         <Field label="Odstęp do (min)" htmlFor="se-max">
                              <Input id="se-max" type="number" min={1} max={60} value={maxGap} onChange={(e) => setMaxGap(e.target.value)} />
                         </Field>
                    </div>
                    <div className="flex flex-col gap-1.5">
                         <span className="text-caption font-medium text-fg-muted">Skrzynki w puli</span>
                         {mailboxes.length === 0 ? (
                              <p className="text-small text-fg-subtle">Najpierw podłącz skrzynkę w zakładce Skrzynki.</p>
                         ) : (
                              mailboxes.map((mb) => (
                                   <label key={mb.id} className="flex items-center gap-2 text-body text-fg">
                                        <input
                                             type="checkbox"
                                             className="size-4 accent-accent"
                                             checked={pool.includes(mb.id)}
                                             onChange={(e) => setPool((p) => (e.target.checked ? [...p, mb.id] : p.filter((id) => id !== mb.id)))}
                                        />
                                        {mb.email}
                                        {mb.status !== 'active' && <Badge tone="warning">{mb.status}</Badge>}
                                   </label>
                              ))
                         )}
                    </div>
               </fieldset>
          </Panel>
     );
}
