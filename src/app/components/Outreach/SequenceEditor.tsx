'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft, Pause, Play, Plus, Archive, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge, Button, Field, IconButton, Input, Select, Textarea } from '@/components/ui';
import {
     useDeleteOutreachSequenceMutation,
     useGetOutreachMailboxesQuery,
     useGetOutreachSequenceQuery,
     useGetOutreachWorkspacesQuery,
     usePreviewOutreachStepQuery,
     useSaveOutreachStepsMutation,
     useSetOutreachSequenceStatusMutation,
     useUpdateOutreachSequenceMutation,
} from '@/app/store/outreachApi';
import type { OutreachSequence, OutreachSequenceKind, OutreachStep } from '@/app/types/outreachTypes';
import Loader from '@/app/components/Loader';
import { SEQUENCE_KIND, SEQUENCE_STATUS, can, errorText } from './shared';

const VARIABLES = ['first_name', 'last_name', 'full_name', 'company', 'position', 'email'];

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
 * Editor of one sequence: settings, mailbox pool, steps, preview and status.
 * Recipients are managed in {@link Recipients} below the steps.
 *
 * @param props.workspaceId - Space.
 * @param props.sequenceId - Sequence.
 * @param props.recipients - Recipients section rendered under the steps.
 */
export default function SequenceEditor({ workspaceId, sequenceId, recipients }: { workspaceId: string; sequenceId: string; recipients?: (seq: OutreachSequence, editable: boolean) => ReactNode }) {
     const { data: workspaces = [] } = useGetOutreachWorkspacesQuery();
     const role = workspaces.find((w) => w.id === workspaceId)?.my_role;
     const { data: seq, isLoading } = useGetOutreachSequenceQuery(sequenceId);
     const editable = can(role, 'sender') && seq?.status !== 'archived';

     if (isLoading || !seq) return <Loader />;

     return (
          <div className="flex flex-col gap-6">
               <Link href={`/outreach/${workspaceId}?tab=sequences`} className="inline-flex items-center gap-1 text-small text-fg-muted hover:text-fg">
                    <ChevronLeft className="size-4" /> Sekwencje
               </Link>
               <StatusBar seq={seq} workspaceId={workspaceId} editable={can(role, 'sender')} />
               <SettingsSection seq={seq} workspaceId={workspaceId} editable={editable} />
               <StepsSection seq={seq} workspaceId={workspaceId} editable={editable} />
               {recipients?.(seq, editable)}
          </div>
     );
}

/**
 * Name, status and the start / pause / archive / delete actions.
 *
 * @param props.seq - Sequence.
 * @param props.workspaceId - Space.
 * @param props.editable - Caller may change it.
 */
function StatusBar({ seq, workspaceId, editable }: { seq: OutreachSequence; workspaceId: string; editable: boolean }) {
     const router = useRouter();
     const [setStatus, { isLoading }] = useSetOutreachSequenceStatusMutation();
     const [remove] = useDeleteOutreachSequenceMutation();
     const status = SEQUENCE_STATUS[seq.status];

     const change = async (next: 'active' | 'paused' | 'archived', ok: string) => {
          try {
               await setStatus({ id: seq.id, workspaceId, status: next }).unwrap();
               toast.success(ok);
          } catch (err) {
               toast.error(errorText(err, 'Nie udało się'));
          }
     };

     return (
          <div className="flex flex-wrap items-center gap-3">
               <h1 className="text-heading text-fg">{seq.name}</h1>
               <Badge tone={status.tone}>{status.label}</Badge>
               <span className="flex-1" />
               {editable && seq.status !== 'archived' && (
                    <>
                         {seq.status === 'active' ? (
                              <Button leadingIcon={<Pause />} onClick={() => change('paused', 'Wysyłka wstrzymana')} disabled={isLoading}>Wstrzymaj</Button>
                         ) : (
                              <Button variant="primary" leadingIcon={<Play />} onClick={() => change('active', 'Sekwencja uruchomiona')} disabled={isLoading}>Uruchom wysyłkę</Button>
                         )}
                         <IconButton aria-label="Archiwizuj" icon={<Archive />} onClick={() => change('archived', 'Zarchiwizowano')} />
                         {seq.status === 'draft' && (
                              <IconButton
                                   aria-label="Usuń sekwencję"
                                   icon={<Trash2 />}
                                   onClick={async () => {
                                        try {
                                             await remove({ id: seq.id, workspaceId }).unwrap();
                                             router.replace(`/outreach/${workspaceId}?tab=sequences`);
                                        } catch (err) {
                                             toast.error(errorText(err, 'Nie udało się usunąć'));
                                        }
                                   }}
                              />
                         )}
                    </>
               )}
          </div>
     );
}

/**
 * Name, kind, spacing between e-mails and the mailbox pool.
 *
 * @param props.seq - Sequence.
 * @param props.workspaceId - Space.
 * @param props.editable - Caller may change it.
 */
function SettingsSection({ seq, workspaceId, editable }: { seq: OutreachSequence; workspaceId: string; editable: boolean }) {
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
          <Panel title="Ustawienia" actions={editable && <Button size="sm" variant="primary" onClick={save} disabled={isLoading}>Zapisz ustawienia</Button>}>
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

/**
 * Steps editor with a live preview of the chosen step.
 *
 * @param props.seq - Sequence.
 * @param props.workspaceId - Space.
 * @param props.editable - Caller may change it.
 */
function StepsSection({ seq, workspaceId, editable }: { seq: OutreachSequence; workspaceId: string; editable: boolean }) {
     const [save, { isLoading }] = useSaveOutreachStepsMutation();
     const [steps, setSteps] = useState<OutreachStep[]>(seq.steps.length ? seq.steps : [{ position: 0, delay_days: 0, subject: '', body: '', mode: 'new_thread' }]);
     const [previewAt, setPreviewAt] = useState(0);
     const saved = seq.steps.length > previewAt;
     const { data: preview } = usePreviewOutreachStepQuery({ sequenceId: seq.id, position: previewAt }, { skip: !saved });

     useEffect(() => {
          if (seq.steps.length) setSteps(seq.steps);
     }, [seq.steps]);

     const patch = (i: number, change: Partial<OutreachStep>) => setSteps((list) => list.map((s, idx) => (idx === i ? { ...s, ...change } : s)));

     const submit = async () => {
          try {
               await save({ sequenceId: seq.id, workspaceId, steps: steps.map((s, position) => ({ ...s, position })) }).unwrap();
               toast.success('Maile zapisane');
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     return (
          <Panel title="Maile" actions={editable && <Button size="sm" variant="primary" onClick={submit} disabled={isLoading}>Zapisz maile</Button>}>
               <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
                    <div className="flex flex-col gap-4">
                         <p className="text-small text-fg-muted">
                              Zmienne: {VARIABLES.map((v) => <code key={v} className="mr-1 rounded bg-bg-active px-1">{`{{${v}}}`}</code>)} oraz własne pola odbiorcy, np. <code className="rounded bg-bg-active px-1">{'{{link}}'}</code>. Domyślna wartość: <code className="rounded bg-bg-active px-1">{'{{first_name|Państwu}}'}</code>.
                         </p>
                         {steps.map((step, i) => (
                              <fieldset key={i} disabled={!editable} className="flex flex-col gap-3 rounded-md border border-border p-3">
                                   <div className="flex flex-wrap items-center gap-3">
                                        <span className="text-small font-medium text-fg">Mail {i + 1}</span>
                                        {i > 0 && (
                                             <>
                                                  <label className="flex items-center gap-2 text-small text-fg-muted">
                                                       po
                                                       <Input size="sm" type="number" min={1} max={60} wrapperClassName="w-16" value={String(step.delay_days)} onChange={(e) => patch(i, { delay_days: Number(e.target.value) })} aria-label={`Opóźnienie maila ${i + 1}`} />
                                                       dniach roboczych bez odpowiedzi
                                                  </label>
                                                  <Select size="sm" wrapperClassName="w-44" value={step.mode} onChange={(e) => patch(i, { mode: e.target.value as OutreachStep['mode'] })} aria-label={`Tryb maila ${i + 1}`}>
                                                       <option value="reply">w tym samym wątku</option>
                                                       <option value="new_thread">jako nowy wątek</option>
                                                  </Select>
                                             </>
                                        )}
                                        <span className="flex-1" />
                                        <Button size="sm" variant="ghost" onClick={() => setPreviewAt(i)}>Podgląd</Button>
                                        {editable && steps.length > 1 && <IconButton size="sm" aria-label={`Usuń mail ${i + 1}`} icon={<Trash2 />} onClick={() => setSteps((l) => l.filter((_, idx) => idx !== i))} />}
                                   </div>
                                   <Input value={step.subject} onChange={(e) => patch(i, { subject: e.target.value })} placeholder="Temat" aria-label={`Temat maila ${i + 1}`} />
                                   <Textarea rows={7} value={step.body} onChange={(e) => patch(i, { body: e.target.value })} placeholder="Treść (zwykły tekst)" aria-label={`Treść maila ${i + 1}`} />
                              </fieldset>
                         ))}
                         {editable && steps.length < 7 && (
                              <Button leadingIcon={<Plus />} onClick={() => setSteps((l) => [...l, { position: l.length, delay_days: 5, subject: l[0]?.subject ?? '', body: '', mode: 'reply' }])}>
                                   Dodaj przypomnienie
                              </Button>
                         )}
                    </div>
                    <aside className="flex flex-col gap-2 rounded-md border border-border bg-bg-app p-3 lg:sticky lg:top-4 lg:self-start">
                         <span className="text-caption font-medium text-fg-muted">Podgląd maila {previewAt + 1} (przykładowy odbiorca)</span>
                         {!saved || !preview ? (
                              <p className="text-small text-fg-subtle">Zapisz maile, żeby zobaczyć podgląd.</p>
                         ) : (
                              <>
                                   <p className="text-small text-fg-muted">Od: {preview.from ?? 'brak skrzynki w puli'}</p>
                                   <p className="text-body font-medium text-fg">{preview.subject}</p>
                                   <pre className="whitespace-pre-wrap font-sans text-small text-fg">{preview.body}</pre>
                                   {preview.missing.length > 0 && <p className="text-small text-warning">Brak wartości: {preview.missing.join(', ')}</p>}
                              </>
                         )}
                    </aside>
               </div>
          </Panel>
     );
}
