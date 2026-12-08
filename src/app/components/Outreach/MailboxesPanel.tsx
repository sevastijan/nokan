'use client';

import { useState } from 'react';
import { Inbox, Plus, RefreshCw, Send, Settings2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge, Button, Dialog, EmptyState, Field, IconButton, Input, Select, Textarea } from '@/components/ui';
import {
     useGetOutreachMailboxAliasesQuery,
     useCheckOutreachMailboxMutation,
     useGetOutreachMailboxesQuery,
     useRemoveOutreachMailboxMutation,
     useSendOutreachTestEmailMutation,
     useUpdateOutreachMailboxMutation,
} from '@/app/store/outreachApi';
import type { OutreachMailbox, OutreachMailboxStatus, OutreachRole } from '@/app/types/outreachTypes';
import Loader from '@/app/components/Loader';
import { can, errorText } from './shared';

const STATUS: Record<OutreachMailboxStatus, { label: string; tone: 'accent' | 'warning' | 'danger' | 'neutral' }> = {
     active: { label: 'aktywna', tone: 'accent' },
     paused: { label: 'wstrzymana', tone: 'neutral' },
     error: { label: 'do poprawy', tone: 'warning' },
     disconnected: { label: 'odłączona', tone: 'danger' },
};

/**
 * Sender mailboxes of a space: connect Gmail, limits, check, test e-mail.
 *
 * @param props.workspaceId - Space.
 * @param props.role - Caller's role (admins manage, others only look).
 */
export default function MailboxesPanel({ workspaceId, role }: { workspaceId: string; role: OutreachRole }) {
     const { data: mailboxes = [], isLoading } = useGetOutreachMailboxesQuery(workspaceId);
     const [check] = useCheckOutreachMailboxMutation();
     const [sendTest] = useSendOutreachTestEmailMutation();
     const [remove] = useRemoveOutreachMailboxMutation();
     const [editing, setEditing] = useState<OutreachMailbox | null>(null);
     const admin = can(role, 'admin');
     const connectUrl = `/api/outreach/google/start?workspaceId=${encodeURIComponent(workspaceId)}`;

     const run = async (action: () => Promise<unknown>, ok: string | ((r: unknown) => string)) => {
          try {
               const result = await action();
               toast.success(typeof ok === 'string' ? ok : ok(result));
          } catch (err) {
               toast.error(errorText(err, 'Nie udało się'));
          }
     };

     if (isLoading) return <Loader />;

     return (
          <section className="flex flex-col gap-4">
               <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-body text-fg-muted">Kampania rozkłada wysyłkę na skrzynki z puli. Przypomnienie wychodzi zawsze z tej samej skrzynki co pierwszy mail.</p>
                    {admin && (
                         <a href={connectUrl} className="inline-flex h-control items-center gap-2 rounded-md bg-accent px-3 text-body font-medium text-accent-fg hover:bg-accent-hover">
                              <Plus className="size-4" /> Podłącz skrzynkę Gmail
                         </a>
                    )}
               </div>

               {mailboxes.length === 0 ? (
                    <EmptyState icon={<Inbox />} title="Brak skrzynek" description="Podłącz skrzynkę Google Workspace, z której mają wychodzić maile." />
               ) : (
                    <ul className="divide-y divide-border rounded-lg border border-border bg-bg-raised">
                         {mailboxes.map((mb) => (
                              <li key={mb.id} className="flex flex-col gap-2 px-4 py-3">
                                   <div className="flex flex-wrap items-center gap-3">
                                        <div className="min-w-0 flex-1">
                                             <p className="truncate text-body text-fg">
                                                  {mb.display_name ? `${mb.display_name} ` : ''}
                                                  <span className="text-fg-muted">&lt;{mb.send_as ?? mb.email}&gt;</span>
                                                  {mb.send_as && <span className="text-small text-fg-muted"> przez {mb.email}</span>}
                                             </p>
                                             <p className="text-small tabular-nums text-fg-muted">
                                                  {mb.sent_last_24h}/{mb.daily_limit} w ciągu 24 h · okno {mb.window_start_hour}:00-{mb.window_end_hour}:00 ({mb.timezone})
                                             </p>
                                        </div>
                                        <Badge tone={STATUS[mb.status].tone}>{STATUS[mb.status].label}</Badge>
                                        {admin && (
                                             <div className="flex items-center gap-1">
                                                  <IconButton aria-label="Sprawdź skrzynkę i DNS" icon={<RefreshCw />} onClick={() => void run(() => check({ id: mb.id, workspaceId }).unwrap(), (r) => ((r as { status: string }).status === 'active' ? 'Skrzynka działa' : 'Sprawdzone, są problemy'))} />
                                                  <IconButton aria-label="Wyślij test do siebie" icon={<Send />} onClick={() => void run(() => sendTest({ id: mb.id, workspaceId }).unwrap(), (r) => `Wysłano test na ${(r as { sentTo: string }).sentTo}`)} />
                                                  <IconButton aria-label="Ustawienia skrzynki" icon={<Settings2 />} onClick={() => setEditing(mb)} />
                                                  <IconButton aria-label={`Odłącz ${mb.email}`} icon={<Trash2 />} onClick={() => void run(() => remove({ id: mb.id, workspaceId }).unwrap(), 'Skrzynka odłączona')} />
                                             </div>
                                        )}
                                   </div>
                                   {mb.status_reason && <p className="text-small text-warning">{mb.status_reason}</p>}
                                   {mb.status === 'disconnected' && admin && (
                                        <a href={connectUrl} className="text-small text-accent-text underline">Podłącz ponownie</a>
                                   )}
                              </li>
                         ))}
                    </ul>
               )}

               {editing && <MailboxDialog mailbox={editing} workspaceId={workspaceId} onClose={() => setEditing(null)} />}
          </section>
     );
}

/**
 * Settings of one mailbox.
 *
 * @param props.mailbox - The mailbox.
 * @param props.workspaceId - Space (for cache refresh).
 * @param props.onClose - Called when closed.
 */
function MailboxDialog({ mailbox, workspaceId, onClose }: { mailbox: OutreachMailbox; workspaceId: string; onClose: () => void }) {
     const [update, { isLoading }] = useUpdateOutreachMailboxMutation();
     const [displayName, setDisplayName] = useState(mailbox.display_name ?? '');
     const [limit, setLimit] = useState(String(mailbox.daily_limit));
     const [start, setStart] = useState(String(mailbox.window_start_hour));
     const [end, setEnd] = useState(String(mailbox.window_end_hour));
     const [signature, setSignature] = useState(mailbox.signature ?? '');
     const [paused, setPaused] = useState(mailbox.status === 'paused');
     const [sendAs, setSendAs] = useState(mailbox.send_as ?? '');
     const { data: aliases, isFetching: loadingAliases, error: aliasError } = useGetOutreachMailboxAliasesQuery(mailbox.id);

     const submit = async () => {
          try {
               await update({
                    id: mailbox.id,
                    workspaceId,
                    data: {
                         display_name: displayName || null,
                         daily_limit: Number(limit),
                         window_start_hour: Number(start),
                         window_end_hour: Number(end),
                         signature: signature || null,
                         ...(sendAs !== (mailbox.send_as ?? '') ? { send_as: sendAs || null } : {}),
                         ...(paused !== (mailbox.status === 'paused') ? { status: paused ? 'paused' : 'active' } : {}),
                    },
               }).unwrap();
               toast.success('Zapisano');
               onClose();
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     return (
          <Dialog
               open
               onClose={onClose}
               title={mailbox.email}
               footer={
                    <>
                         <Button onClick={onClose}>Anuluj</Button>
                         <Button variant="primary" onClick={submit} disabled={isLoading}>Zapisz</Button>
                    </>
               }
          >
               <div className="flex flex-col gap-4">
                    <Field label="Wysyłaj jako" htmlFor="mb-send-as" help={aliasError ? errorText(aliasError, 'Nie udało się pobrać aliasów z Gmaila') : 'Aliasy z ustawienia Gmaila "Wyślij jako". Odpowiedzi na alias też są rozpoznawane.'}>
                         <Select id="mb-send-as" value={sendAs} onChange={(e) => setSendAs(e.target.value)} disabled={loadingAliases}>
                              <option value="">{mailbox.email} (adres skrzynki)</option>
                              {(aliases ?? []).filter((a) => !a.isPrimary).map((a) => (
                                   <option key={a.email} value={a.email}>{a.name ? `${a.name} <${a.email}>` : a.email}</option>
                              ))}
                              {mailbox.send_as && !(aliases ?? []).some((a) => a.email === mailbox.send_as) && <option value={mailbox.send_as}>{mailbox.send_as}</option>}
                         </Select>
                    </Field>
                    <Field label="Nazwa nadawcy" htmlFor="mb-name" help="Widoczna u odbiorcy, np. Sebastian z HeyWesele.">
                         <Input id="mb-name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
                    </Field>
                    <div className="grid grid-cols-3 gap-3">
                         <Field label="Limit dzienny" htmlFor="mb-limit" help="Nowa skrzynka: 20-30">
                              <Input id="mb-limit" type="number" min={1} max={500} value={limit} onChange={(e) => setLimit(e.target.value)} />
                         </Field>
                         <Field label="Od godziny" htmlFor="mb-start">
                              <Input id="mb-start" type="number" min={0} max={23} value={start} onChange={(e) => setStart(e.target.value)} />
                         </Field>
                         <Field label="Do godziny" htmlFor="mb-end">
                              <Input id="mb-end" type="number" min={1} max={24} value={end} onChange={(e) => setEnd(e.target.value)} />
                         </Field>
                    </div>
                    <Field label="Podpis" htmlFor="mb-sig" help="Imię, firma, telefon. Doklejany pod każdym mailem.">
                         <Textarea id="mb-sig" rows={4} value={signature} onChange={(e) => setSignature(e.target.value)} />
                    </Field>
                    <label className="flex items-center gap-2 text-body text-fg">
                         <input type="checkbox" checked={paused} onChange={(e) => setPaused(e.target.checked)} className="size-4 accent-accent" />
                         Wstrzymaj wysyłkę z tej skrzynki
                    </label>
               </div>
          </Dialog>
     );
}
