'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button, IconButton, Input, Select, Textarea } from '@/components/ui';
import { usePreviewOutreachStepQuery, useSaveOutreachStepsMutation } from '@/app/store/outreachApi';
import type { OutreachSequence, OutreachStep } from '@/app/types/outreachTypes';
import { errorText } from './shared';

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
 * Steps editor with a live preview of the chosen step.
 *
 * @param props.seq - Sequence.
 * @param props.workspaceId - Space.
 * @param props.editable - Caller may change it.
 */
export function StepsSection({ seq, workspaceId, editable }: { seq: OutreachSequence; workspaceId: string; editable: boolean }) {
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
          <Panel title="Maile" actions={editable && <Button size="sm" onClick={submit} disabled={isLoading}>Zapisz maile</Button>}>
               <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
                    <div className="flex min-w-0 flex-col gap-4">
                         <p className="text-small text-fg-muted">
                              Zmienne: {VARIABLES.map((v) => <code key={v} className="mr-1 rounded bg-bg-active px-1">{`{{${v}}}`}</code>)} oraz własne pola odbiorcy, np. <code className="rounded bg-bg-active px-1">{'{{link}}'}</code>. Domyślna wartość: <code className="rounded bg-bg-active px-1">{'{{first_name|Państwu}}'}</code>.
                         </p>
                         {steps.map((step, i) => (
                              <fieldset key={i} disabled={!editable} className="flex min-w-0 flex-col gap-3 rounded-md border border-border p-3">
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
                    <aside className="flex min-w-0 flex-col gap-2 rounded-md border border-border bg-bg-app p-3 lg:sticky lg:top-4 lg:self-start">
                         <span className="text-caption font-medium text-fg-muted">Podgląd maila {previewAt + 1} (przykładowy odbiorca)</span>
                         {!saved || !preview ? (
                              <p className="text-small text-fg-subtle">Zapisz maile, żeby zobaczyć podgląd.</p>
                         ) : (
                              <>
                                   <p className="text-small text-fg-muted">Od: {preview.from ?? 'brak skrzynki w puli'}</p>
                                   <p className="text-body font-medium text-fg">{preview.subject}</p>
                                   <pre className="whitespace-pre-wrap break-words font-sans text-small text-fg">{preview.body}</pre>
                                   {preview.missing.length > 0 && <p className="text-small text-warning">Brak wartości: {preview.missing.join(', ')}</p>}
                              </>
                         )}
                    </aside>
               </div>
          </Panel>
     );
}
