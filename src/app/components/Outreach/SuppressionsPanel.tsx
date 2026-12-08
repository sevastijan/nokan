'use client';

import { useState } from 'react';
import { Ban, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge, Button, EmptyState, Field, IconButton, Input, Textarea } from '@/components/ui';
import { useAddOutreachSuppressionsMutation, useGetOutreachSuppressionsQuery, useRemoveOutreachSuppressionMutation } from '@/app/store/outreachApi';
import type { OutreachRole, OutreachSuppression } from '@/app/types/outreachTypes';
import Loader from '@/app/components/Loader';
import { can, errorText, formatDateTime } from './shared';

/** Polish labels of suppression reasons. */
const REASONS: Record<OutreachSuppression['reason'], string> = {
     unsubscribed: 'wypisał się',
     refused: 'odmówił zgody',
     bounced: 'odbicie',
     manual: 'dodany ręcznie',
};

/**
 * Suppression list of a space: addresses and domains that never get e-mail from it.
 *
 * @param props.workspaceId - Space.
 * @param props.role - Caller's role (removal needs admin).
 */
export default function SuppressionsPanel({ workspaceId, role }: { workspaceId: string; role: OutreachRole }) {
     const { data: rows = [], isLoading } = useGetOutreachSuppressionsQuery(workspaceId);
     const [add, { isLoading: adding }] = useAddOutreachSuppressionsMutation();
     const [remove] = useRemoveOutreachSuppressionMutation();
     const [text, setText] = useState('');
     const [filter, setFilter] = useState('');

     const submit = async () => {
          const values = text.split(/[\s,;]+/).filter(Boolean);
          if (!values.length) return;
          try {
               const res = await add({ workspaceId, values }).unwrap();
               toast.success(`Dodano ${res.added}${res.invalid.length ? `. Pominięto błędne: ${res.invalid.join(', ')}` : ''}`);
               setText('');
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     const drop = async (row: OutreachSuppression) => {
          try {
               await remove({ workspaceId, id: row.id }).unwrap();
               toast.success('Usunięto z listy');
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     const visible = filter ? rows.filter((r) => r.value.includes(filter.trim().toLowerCase())) : rows;

     return (
          <div className="flex flex-col gap-4">
               <section className="rounded-lg border border-border bg-bg-raised p-4">
                    <Field label="Dodaj adresy lub domeny" htmlFor="sup-add" help="Po jednym w linii albo po przecinku. Sama domena (np. firma.pl) blokuje wszystkie adresy w niej. Trwające sekwencje tych adresów zostaną zatrzymane.">
                         <Textarea id="sup-add" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={'biuro@sala.pl\nkonkurencja.pl'} />
                    </Field>
                    <div className="mt-3 flex justify-end">
                         <Button variant="primary" onClick={submit} disabled={adding || !text.trim()}>Dodaj do listy</Button>
                    </div>
               </section>
               <section className="rounded-lg border border-border bg-bg-raised">
                    <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
                         <h2 className="text-body font-medium text-fg">Lista blokad ({rows.length})</h2>
                         <Input className="max-w-60" placeholder="Szukaj" value={filter} onChange={(e) => setFilter(e.target.value)} />
                    </div>
                    {isLoading ? (
                         <div className="p-6"><Loader /></div>
                    ) : visible.length === 0 ? (
                         <EmptyState icon={<Ban />} title="Pusta lista" description="Tu trafiają wypisani, odmowy zgody i odbicia." className="py-10" />
                    ) : (
                         <ul className="divide-y divide-border">
                              {visible.map((r) => (
                                   <li key={r.id} className="flex items-center gap-3 px-4 py-2">
                                        <span className="min-w-0 flex-1 truncate text-body text-fg">{r.kind === 'domain' ? `@${r.value}` : r.value}</span>
                                        <Badge tone={r.reason === 'manual' ? 'outline' : r.reason === 'bounced' ? 'danger' : 'neutral'}>{REASONS[r.reason]}</Badge>
                                        <span className="hidden text-caption text-fg-muted sm:inline">{formatDateTime(r.created_at)}</span>
                                        {can(role, 'admin') && (r.reason === 'manual' || r.reason === 'bounced') && <IconButton size="sm" aria-label="Usuń z listy" icon={<Trash2 />} onClick={() => drop(r)} />}
                                   </li>
                              ))}
                         </ul>
                    )}
               </section>
          </div>
     );
}
