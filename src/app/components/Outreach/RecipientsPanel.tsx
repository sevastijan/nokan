'use client';

import { useMemo, useState } from 'react';
import { ClipboardPaste, Pause, Play, Trash2, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Badge, Button, Dialog, EmptyState, Field, IconButton, Input, Select, Textarea } from '@/components/ui';
import {
     useEnrollOutreachContactsMutation,
     useGetOutreachContactOptionsQuery,
     useGetOutreachEnrollmentsQuery,
     useImportOutreachRecipientsMutation,
     useRemoveOutreachEnrollmentMutation,
     useSetOutreachContactConsentMutation,
     useUpdateOutreachEnrollmentMutation,
} from '@/app/store/outreachApi';
import type { OutreachConsent, OutreachEnrollment, OutreachEnrollResult, OutreachSequence, OutreachSkipReason } from '@/app/types/outreachTypes';
import Loader from '@/app/components/Loader';
import { errorText, formatDateTime } from './shared';
import { parseRecipients } from './recipientImport';

/** Polish labels and tones of enrollment statuses. */
const ENROLLMENT_STATUS: Record<string, { label: string; tone: 'accent' | 'warning' | 'neutral' | 'danger' | 'info' | 'outline' }> = {
     active: { label: 'w kolejce', tone: 'accent' },
     paused: { label: 'wstrzymany', tone: 'warning' },
     replied: { label: 'odpisał', tone: 'info' },
     bounced: { label: 'odbicie', tone: 'danger' },
     unsubscribed: { label: 'wypisany', tone: 'neutral' },
     finished: { label: 'zakończył', tone: 'outline' },
     failed: { label: 'błąd', tone: 'danger' },
};

/** Polish labels of consent statuses. */
const CONSENT_LABELS: Record<OutreachConsent, string> = { none: 'brak', asked: 'zapytany', granted: 'zgoda', refused: 'odmowa' };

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
 * Recipients of a sequence: list with status, adding from CRM or a pasted list,
 * per-recipient variables, consent, pause and removal.
 *
 * @param props.workspaceId - Space.
 * @param props.sequence - Sequence.
 * @param props.editable - Whether the caller is a sender or admin.
 */
export default function RecipientsPanel({ workspaceId, sequence, editable }: { workspaceId: string; sequence: OutreachSequence; editable: boolean }) {
     const { data: rows = [], isLoading } = useGetOutreachEnrollmentsQuery(sequence.id);
     const [dialog, setDialog] = useState<'crm' | 'paste' | null>(null);
     const [editing, setEditing] = useState<OutreachEnrollment | null>(null);
     const [update] = useUpdateOutreachEnrollmentMutation();
     const [remove] = useRemoveOutreachEnrollmentMutation();
     const canAdd = editable && sequence.status !== 'archived';

     const run = async (action: () => Promise<unknown>, ok: string) => {
          try {
               await action();
               toast.success(ok);
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     return (
          <section className="rounded-lg border border-border bg-bg-raised">
               <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
                    <h2 className="text-body font-medium text-fg">Odbiorcy ({rows.length})</h2>
                    {canAdd && (
                         <div className="flex gap-2">
                              <Button size="sm" leadingIcon={<ClipboardPaste />} onClick={() => setDialog('paste')}>Wklej listę</Button>
                              <Button size="sm" variant="primary" leadingIcon={<UserPlus />} onClick={() => setDialog('crm')}>Dodaj z CRM</Button>
                         </div>
                    )}
               </div>
               {sequence.kind === 'offer' && <p className="border-b border-border px-4 py-2 text-caption text-fg-muted">Sekwencja ofertowa: dodasz tylko kontakty ze zgodą na informację handlową (art. 398 PKE).</p>}
               {isLoading ? (
                    <div className="p-6"><Loader /></div>
               ) : rows.length === 0 ? (
                    <EmptyState icon={<UserPlus />} title="Brak odbiorców" description="Dodaj kontakty z CRM albo wklej listę z arkusza." className="py-10" />
               ) : (
                    <ul className="divide-y divide-border">
                         {rows.map((r) => {
                              const status = ENROLLMENT_STATUS[r.status] ?? { label: r.status, tone: 'neutral' as const };
                              const vars = Object.entries(r.variables);
                              return (
                                   <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                                        <div className="min-w-0 flex-1">
                                             <p className="truncate text-body text-fg">
                                                  {[r.contact.first_name, r.contact.last_name].filter(Boolean).join(' ') || r.contact.email}
                                                  <span className="text-fg-muted"> · {r.contact.company.name}</span>
                                             </p>
                                             <p className="truncate text-caption text-fg-muted">
                                                  {r.contact.email} · zgoda: {CONSENT_LABELS[r.contact.consent_status]} · wysłane: {r.sent_count}
                                                  {r.next_send_at ? ` · następny: ${formatDateTime(r.next_send_at)}` : ''}
                                                  {vars.length ? ` · ${vars.map(([k]) => k).join(', ')}` : ''}
                                             </p>
                                             {r.last_error && <p className="text-caption text-danger">{r.last_error}</p>}
                                        </div>
                                        <Badge tone={status.tone}>{status.label}</Badge>
                                        {editable && (
                                             <div className="flex gap-1">
                                                  <Button size="sm" variant="ghost" onClick={() => setEditing(r)}>Szczegóły</Button>
                                                  {r.status === 'active' && <IconButton size="sm" aria-label="Wstrzymaj" icon={<Pause />} onClick={() => run(() => update({ id: r.id, sequenceId: sequence.id, data: { status: 'paused' } }).unwrap(), 'Wstrzymano')} />}
                                                  {r.status === 'paused' && <IconButton size="sm" aria-label="Wznów" icon={<Play />} onClick={() => run(() => update({ id: r.id, sequenceId: sequence.id, data: { status: 'active' } }).unwrap(), 'Wznowiono')} />}
                                                  {r.sent_count === 0 && <IconButton size="sm" aria-label="Usuń z sekwencji" icon={<Trash2 />} onClick={() => run(() => remove({ id: r.id, sequenceId: sequence.id }).unwrap(), 'Usunięto')} />}
                                             </div>
                                        )}
                                   </li>
                              );
                         })}
                    </ul>
               )}
               {dialog === 'crm' && <CrmPicker workspaceId={workspaceId} sequence={sequence} onClose={() => setDialog(null)} />}
               {dialog === 'paste' && <PasteImport workspaceId={workspaceId} sequence={sequence} onClose={() => setDialog(null)} />}
               {editing && <RecipientDialog workspaceId={workspaceId} sequenceId={sequence.id} enrollment={editing} onClose={() => setEditing(null)} />}
          </section>
     );
}

/**
 * Picks CRM contacts for the sequence.
 *
 * @param props.workspaceId - Space.
 * @param props.sequence - Sequence.
 * @param props.onClose - Closes the dialog.
 */
function CrmPicker({ workspaceId, sequence, onClose }: { workspaceId: string; sequence: OutreachSequence; onClose: () => void }) {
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
function PasteImport({ workspaceId, sequence, onClose }: { workspaceId: string; sequence: OutreachSequence; onClose: () => void }) {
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

/**
 * Variables and consent of one recipient.
 *
 * @param props.workspaceId - Space.
 * @param props.sequenceId - Sequence.
 * @param props.enrollment - Recipient.
 * @param props.onClose - Closes the dialog.
 */
function RecipientDialog({ workspaceId, sequenceId, enrollment, onClose }: { workspaceId: string; sequenceId: string; enrollment: OutreachEnrollment; onClose: () => void }) {
     const [vars, setVars] = useState(() => Object.entries(enrollment.variables).map(([k, v]) => `${k}=${v}`).join('\n'));
     const [consent, setConsent] = useState<OutreachConsent>(enrollment.contact.consent_status);
     const [update, { isLoading: saving }] = useUpdateOutreachEnrollmentMutation();
     const [setContactConsent, { isLoading: savingConsent }] = useSetOutreachContactConsentMutation();

     const submit = async () => {
          const variables: Record<string, string> = {};
          for (const line of vars.split('\n')) {
               const at = line.indexOf('=');
               if (at > 0) variables[line.slice(0, at).trim()] = line.slice(at + 1).trim();
          }
          try {
               await update({ id: enrollment.id, sequenceId, data: { variables } }).unwrap();
               if (consent !== enrollment.contact.consent_status) await setContactConsent({ workspaceId, sequenceId, contactId: enrollment.contact.id, status: consent, source: 'manual' }).unwrap();
               toast.success('Zapisano');
               onClose();
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     return (
          <Dialog open onClose={onClose} title={enrollment.contact.email ?? 'Odbiorca'} footer={<><Button onClick={onClose}>Anuluj</Button><Button variant="primary" onClick={submit} disabled={saving || savingConsent}>Zapisz</Button></>}>
               <div className="flex flex-col gap-4">
                    <Field label="Zmienne" htmlFor="rcp-vars" help="Jedna na linię: nazwa=wartość. W treści maila: {{nazwa}}.">
                         <Textarea id="rcp-vars" rows={5} value={vars} onChange={(e) => setVars(e.target.value)} />
                    </Field>
                    <Field label="Zgoda na informację handlową" htmlFor="rcp-consent" help="Odmowa dopisuje adres do listy blokad tej przestrzeni i zatrzymuje jego sekwencje.">
                         <Select id="rcp-consent" value={consent} onChange={(e) => setConsent(e.target.value as OutreachConsent)}>
                              {(Object.keys(CONSENT_LABELS) as OutreachConsent[]).map((c) => <option key={c} value={c}>{CONSENT_LABELS[c]}</option>)}
                         </Select>
                    </Field>
               </div>
          </Dialog>
     );
}
