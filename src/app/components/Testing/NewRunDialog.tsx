'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button, Dialog, Field, GrowingTextarea, Input, Select } from '@/components/ui';
import { useCreateTestRunMutation } from '@/app/store/apiSlice';
import type { TestSection } from '@/app/types/testingTypes';

/** Props of {@link NewRunDialog}. */
export interface NewRunDialogProps {
     boardId: string;
     sections: TestSection[];
     onClose: () => void;
     /** Receives the id of the new run. */
     onCreated: (id: string) => void;
}

const keyOf = (s: TestSection) => `${s.part}|${s.section}`;

/** Who tests and what: an e-mail, the scope and notes with addresses and accounts. */
export function NewRunDialog({ boardId, sections, onClose, onCreated }: NewRunDialogProps) {
     const [create, { isLoading }] = useCreateTestRunMutation();
     const [email, setEmail] = useState('');
     const [title, setTitle] = useState('');
     const [instructions, setInstructions] = useState('');
     const [priority, setPriority] = useState(1);
     // Private modules stay off until somebody ticks them on purpose
     const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set(sections.filter((s) => !s.internal).map(keyOf)));
     const [error, setError] = useState('');

     const parts = useMemo(() => [...new Set(sections.map((s) => s.part))].map((part) => ({ part, items: sections.filter((s) => s.part === part) })), [sections]);
     const sizeOf = (s: TestSection) => s.counts.slice(0, priority).reduce((sum, n) => sum + n, 0);
     const total = sections.filter((s) => picked.has(keyOf(s))).reduce((sum, s) => sum + sizeOf(s), 0);
     const toggle = (keys: string[], on: boolean) =>
          setPicked((now) => {
               const next = new Set(now);
               keys.forEach((key) => (on ? next.add(key) : next.delete(key)));
               return next;
          });

     const submit = async () => {
          setError('');
          const answer = await create({ board_id: boardId, email, title, instructions, max_priority: priority, sections: sections.filter((s) => picked.has(keyOf(s))).map(({ part, section }) => ({ part, section })) });
          if (answer.error || !answer.data) {
               setError((answer.error as { error?: string } | undefined)?.error || 'Nie utworzono testu. Spróbuj jeszcze raz.');
               return;
          }
          if (answer.data.email_sent) toast(`Zaproszenie wysłane do ${email.trim()}.`);
          else toast.error('Test jest gotowy, ale e-mail nie wyszedł. Skopiuj link z testu i wyślij go tej osobie.');
          onCreated(answer.data.run.id);
          onClose();
     };

     return (
          <Dialog
               open
               onClose={onClose}
               title="Nowy test"
               footer={
                    <>
                         <Button onClick={onClose}>Anuluj</Button>
                         <Button variant="primary" disabled={isLoading || !email.trim() || !title.trim() || total === 0} onClick={submit}>
                              Wyślij zaproszenie
                         </Button>
                    </>
               }
          >
               <Field label="E-mail osoby, która testuje" htmlFor="run-email" help="Dostanie link. Zobaczy tylko ten test, bez tablic, zadań i klientów.">
                    <Input id="run-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
               </Field>
               <Field label="Nazwa testu" htmlFor="run-title">
                    <Input id="run-title" value={title} maxLength={200} placeholder="np. Aplikacja na telefonie, styczeń" onChange={(e) => setTitle(e.target.value)} />
               </Field>
               <Field label="Adresy i konta do testów" htmlFor="run-notes" help="Tylko konta testowe. Widzi je osoba testująca i członkowie tej tablicy.">
                    <GrowingTextarea id="run-notes" value={instructions} maxLength={4000} onChange={(e) => setInstructions(e.target.value)} className="min-h-20 rounded-lg border border-border-control px-3.5 py-2.5 text-body text-fg focus-visible:outline-2" />
               </Field>
               <Field label="Jak dokładnie" htmlFor="run-priority">
                    <Select id="run-priority" value={priority} onChange={(e) => setPriority(Number(e.target.value))}>
                         <option value={1}>Tylko najważniejsze</option>
                         <option value={2}>Najważniejsze i ważne</option>
                         <option value={3}>Wszystko</option>
                    </Select>
               </Field>
               <fieldset className="flex flex-col gap-3">
                    <legend className="mb-1.5 text-caption font-medium text-fg-muted">Co sprawdzić (scenariuszy: {total})</legend>
                    {parts.map(({ part, items }) => {
                         const open = items.filter((s) => !s.internal).map(keyOf);
                         return (
                              <div key={part} className="flex flex-col">
                                   <CheckRow strong label={part} checked={open.length > 0 && open.every((key) => picked.has(key))} onChange={(on) => toggle(open, on)} />
                                   {items.map((s) => (
                                        <CheckRow key={keyOf(s)} label={s.section} aside={sizeOf(s)} checked={picked.has(keyOf(s))} onChange={(on) => toggle([keyOf(s)], on)} />
                                   ))}
                              </div>
                         );
                    })}
               </fieldset>
               {error && (
                    <p role="alert" className="text-body text-danger">
                         {error}
                    </p>
               )}
          </Dialog>
     );
}

/** Row with a checkbox; the whole row reacts to a tap. */
function CheckRow({ label, aside, strong = false, checked, onChange }: { label: string; aside?: number; strong?: boolean; checked: boolean; onChange: (on: boolean) => void }) {
     return (
          <label className={strong ? 'flex min-h-9 cursor-pointer items-center gap-3 font-semibold text-fg' : 'flex min-h-9 cursor-pointer items-center gap-3 pl-7 text-fg'}>
               <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4 shrink-0 accent-fg" />
               <span className="min-w-0 flex-1">{label}</span>
               {aside !== undefined && <span className="text-small text-fg-muted tabular-nums">{aside}</span>}
          </label>
     );
}
