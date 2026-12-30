'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Badge, Button, Dialog, Field, Input, Textarea } from '@/components/ui';
import { useEnrollOutreachContactsMutation, useGetOutreachContactOptionsQuery, useImportOutreachRecipientsMutation } from '@/app/store/outreachApi';
import type { OutreachConsent, OutreachEnrollResult, OutreachSequence, OutreachSkipReason } from '@/app/types/outreachTypes';
import Loader from '@/app/components/Loader';
import { errorText } from './shared';
import { parseRecipients } from './recipientImport';

/** Polish labels of consent statuses. */
export const CONSENT_LABELS: Record<OutreachConsent, string> = { none: 'brak', asked: 'zapytany', granted: 'zgoda', refused: 'odmowa' };

/** Polish reasons of skipped contacts. */
const SKIP_LABELS: Record<OutreachSkipReason, string> = {
     no_email: 'brak poprawnego e-maila',
     suppressed: 'na liście blokad lub odmówił',
     already_enrolled: 'już w sekwencji',
     no_consent: 'brak zgody (sekwencja ofertowa)',
     not_found: 'nie ma takiego kontaktu',
};

/**
 * Toasts the outcome of adding recipients.
 *
 * @param result - Server result.
 */
function reportResult(result: OutreachEnrollResult): void {
     const counts = new Map<OutreachSkipReason, number>();
     for (const s of result.skipped) counts.set(s.reason, (counts.get(s.reason) ?? 0) + 1);
     const skipped = [...counts].map(([reason, n]) => `${n} - ${SKIP_LABELS[reason]}`).join(', ');
     if (result.added) toast.success(`Dodano ${result.added} odbiorców${skipped ? `. Pominięto: ${skipped}` : ''}`);
     else toast.warning(skipped ? `Nikogo nie dodano. Pominięto: ${skipped}` : 'Nikogo nie dodano');
}

/**
 * Picks CRM contacts for the sequence.
 *
 * @param props.workspaceId - Space.
 * @param props.sequence - Sequence.
 * @param props.onClose - Closes the dialog.
 */
export function CrmPicker({ workspaceId, sequence, onClose }: { workspaceId: string; sequence: OutreachSequence; onClose: () => void }) {
     const [query, setQuery] = useState('');
     const [picked, setPicked] = useState<Set<string>>(new Set());
     const { data: options = [], isFetching } = useGetOutreachContactOptionsQuery({ sequenceId: sequence.id, query });
     const [enroll, { isLoading }] = useEnrollOutreachContactsMutation();

     /** @param o - Option. @returns Why it cannot be picked, or null. */
     const blocked = (o: (typeof options)[number]): string | null => {
          if (o.enrolled) return 'już w sekwencji';
          if (!o.email) return 'brak e-maila';
          if (o.suppressed || o.consent_status === 'refused') return 'zablokowany';
          if (sequence.kind === 'offer' && o.consent_status !== 'granted') return 'brak zgody';
          return null;
     };

     const toggle = (id: string) => setPicked((prev) => {
          const next = new Set(prev);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
     });

     const submit = async () => {
          try {
               reportResult(await enroll({ sequenceId: sequence.id, workspaceId, contacts: [...picked].map((contactId) => ({ contactId })) }).unwrap());
               onClose();
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     return (
          <Dialog open onClose={onClose} title="Dodaj z CRM" size="detail" footer={<><Button onClick={onClose}>Anuluj</Button><Button variant="primary" onClick={submit} disabled={isLoading || picked.size === 0}>Dodaj ({picked.size})</Button></>}>
               <div className="flex flex-col gap-3">
                    <Input placeholder="Szukaj po nazwisku, firmie, e-mailu" value={query} onChange={(e) => setQuery(e.target.value)} />
                    {isFetching && options.length === 0 ? (
                         <Loader />
                    ) : options.length === 0 ? (
                         <p className="text-body text-fg-muted">Brak kontaktów w CRM. Użyj opcji Wklej listę.</p>
                    ) : (
                         <ul className="max-h-96 divide-y divide-border overflow-y-auto rounded-md border border-border">
                              {options.map((o) => {
                                   const reason = blocked(o);
                                   return (
                                        <li key={o.id}>
                                             <label className={`flex items-center gap-3 px-3 py-2 ${reason ? 'opacity-60' : 'cursor-pointer hover:bg-bg-hover'}`}>
                                                  <input type="checkbox" className="size-4 accent-accent" disabled={!!reason} checked={picked.has(o.id)} onChange={() => toggle(o.id)} />
                                                  <span className="min-w-0 flex-1">
                                                       <span className="block truncate text-body text-fg">{[o.first_name, o.last_name].filter(Boolean).join(' ') || o.email} <span className="text-fg-muted">· {o.company.name}</span></span>
                                                       <span className="block truncate text-caption text-fg-muted">{o.email ?? 'brak e-maila'} · zgoda: {CONSENT_LABELS[o.consent_status]}</span>
                                                  </span>
                                                  {reason && <Badge tone="outline">{reason}</Badge>}
                                             </label>
                                        </li>
                                   );
                              })}
                         </ul>
                    )}
               </div>
          </Dialog>
     );
}

/**
 * Imports a list pasted from a spreadsheet.
 *
 * @param props.workspaceId - Space.
 * @param props.sequence - Sequence.
 * @param props.onClose - Closes the dialog.
 */
export function PasteImport({ workspaceId, sequence, onClose }: { workspaceId: string; sequence: OutreachSequence; onClose: () => void }) {
     const [text, setText] = useState('');
     const parsed = useMemo(() => parseRecipients(text), [text]);
     const [importRows, { isLoading }] = useImportOutreachRecipientsMutation();

     const submit = async () => {
          try {
               reportResult(await importRows({ sequenceId: sequence.id, workspaceId, rows: parsed.rows }).unwrap());
               onClose();
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     return (
          <Dialog open onClose={onClose} title="Wklej listę odbiorców" size="detail" footer={<><Button onClick={onClose}>Anuluj</Button><Button variant="primary" onClick={submit} disabled={isLoading || parsed.rows.length === 0}>Dodaj ({parsed.rows.length})</Button></>}>
               <div className="flex flex-col gap-3">
                    <Field label="Lista z arkusza" htmlFor="paste-list" help="Pierwszy wiersz to nagłówki: firma, email, imię, nazwisko. Każda inna kolumna staje się zmienną, np. kolumna link_utm to {{link_utm}} w treści. Brakujące firmy i kontakty trafią do CRM.">
                         <Textarea id="paste-list" rows={10} value={text} onChange={(e) => setText(e.target.value)} placeholder={'firma\temail\timię\tlink_utm\nSala Przykładowa\tbiuro@sala.pl\tAnna\thttps://heywesele.pl/?utm_source=sala'} />
                    </Field>
                    {text.trim() && (parsed.errors.length ? (
                         <p className="text-caption text-danger">{parsed.errors.join('. ')}</p>
                    ) : (
                         <p className="text-caption text-fg-muted">
                              Wierszy: {parsed.rows.length}{parsed.variables.length ? ` · zmienne: ${parsed.variables.map((v) => `{{${v}}}`).join(', ')}` : ''}
                         </p>
                    ))}
               </div>
          </Dialog>
     );
}
