'use client';

import { useEffect, useState } from 'react';
import { Mail, Plus, Trash2, UserMinus } from 'lucide-react';
import { toast } from 'sonner';
import { Badge, Button, Dialog, EmptyState, Field, IconButton, Input, SegmentedControl, Select, Stat, Textarea } from '@/components/ui';
import {
     useCreateNewsletterListMutation,
     useDeleteNewsletterListMutation,
     useDeleteNewsletterSubscriberMutation,
     useGetNewsletterListsQuery,
     useGetNewsletterSubscribersQuery,
     useImportNewsletterSubscribersMutation,
     useUnsubscribeNewsletterSubscriberMutation,
     useUpdateNewsletterListMutation,
} from '@/app/store/newsletterApi';
import type { NewsletterList, NewsletterSubscriberStatus } from '@/app/types/newsletterTypes';
import type { OutreachRole } from '@/app/types/outreachTypes';
import Loader from '@/app/components/Loader';
import { can, errorText, formatDateTime } from '@/app/components/Outreach/shared';
import { parseSubscribers } from './subscriberImport';
import ResendCard from './ResendCard';
import IssuesSection from './IssuesSection';
import { formSnippet } from './formSnippet';

/** Polish labels and badge tones of subscriber statuses. */
const STATUS: Record<NewsletterSubscriberStatus, { label: string; tone: 'accent' | 'warning' | 'neutral' | 'danger' | 'outline' }> = {
     subscribed: { label: 'zapisany', tone: 'accent' },
     pending: { label: 'czeka na potwierdzenie', tone: 'warning' },
     unsubscribed: { label: 'wypisany', tone: 'neutral' },
     bounced: { label: 'odbicie', tone: 'danger' },
     complained: { label: 'zgłosił spam', tone: 'danger' },
};

/** Sections of one list. */
type Section = 'issues' | 'subscribers' | 'import' | 'settings';

/**
 * Newsletter lists of a space: pick a list, browse and import subscribers,
 * change its settings.
 *
 * @param props.workspaceId - Space.
 * @param props.role - Caller's role.
 */
export default function NewsletterPanel({ workspaceId, role }: { workspaceId: string; role: OutreachRole }) {
     const { data: lists = [], isLoading } = useGetNewsletterListsQuery(workspaceId);
     const [listId, setListId] = useState<string | null>(null);
     const [creating, setCreating] = useState(false);
     const [section, setSection] = useState<Section>('issues');

     useEffect(() => {
          if (!lists.some((l) => l.id === listId)) setListId(lists[0]?.id ?? null);
     }, [lists, listId]);

     if (isLoading) return <Loader />;
     const list = lists.find((l) => l.id === listId);
     const sections: Array<{ value: Section; label: string }> = [
          ...(can(role, 'sender') ? [{ value: 'issues' as const, label: 'Wydania' }, { value: 'subscribers' as const, label: 'Subskrybenci' }, { value: 'import' as const, label: 'Import' }] : []),
          ...(can(role, 'admin') ? [{ value: 'settings' as const, label: 'Ustawienia listy' }] : []),
     ];
     const current = sections.find((s) => s.value === section)?.value ?? sections[0]?.value;

     return (
          <section className="flex flex-col gap-4">
               <div className="flex flex-wrap items-center gap-3">
                    {lists.length > 0 && (
                         <Select aria-label="Lista" className="max-w-72" value={listId ?? ''} onChange={(e) => setListId(e.target.value)}>
                              {lists.map((l) => (
                                   <option key={l.id} value={l.id}>{l.name}</option>
                              ))}
                         </Select>
                    )}
                    <p className="min-w-0 flex-1 text-body text-fg-muted">Newsletter tylko do osób, które się zapisały. Każdy mail ma link wypisu.</p>
                    {can(role, 'admin') && <Button variant="primary" leadingIcon={<Plus />} onClick={() => setCreating(true)}>Nowa lista</Button>}
               </div>
               {can(role, 'admin') && <ResendCard workspaceId={workspaceId} />}
               {!list ? (
                    <EmptyState icon={<Mail />} title="Brak list" description="Lista to subskrybenci jednego newslettera, np. pary młode z heywesele.pl." />
               ) : (
                    <>
                         <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                              <Stat label="Zapisani" value={list.counts.subscribed} />
                              <Stat label="Czekają na potwierdzenie" value={list.counts.pending} />
                              <Stat label="Wypisani" value={list.counts.unsubscribed} />
                              <Stat label="Odbicia i spam" value={list.counts.bounced + list.counts.complained} />
                         </div>
                         {sections.length > 1 && current && <SegmentedControl aria-label="Sekcje listy" options={sections} value={current} onChange={setSection} />}
                         {current === 'issues' && <IssuesSection list={list} />}
                         {current === 'subscribers' && <SubscribersSection list={list} role={role} />}
                         {current === 'import' && <ImportSection list={list} onDone={() => setSection('subscribers')} />}
                         {current === 'settings' && <ListSettings key={list.id} list={list} />}
                    </>
               )}
               <CreateListDialog workspaceId={workspaceId} open={creating} onClose={() => setCreating(false)} onCreated={(id) => setListId(id)} />
          </section>
     );
}

/**
 * Subscribers of a list with a status filter, search and paging.
 *
 * @param props.list - List.
 * @param props.role - Caller's role (erasure needs admin).
 */
function SubscribersSection({ list, role }: { list: NewsletterList; role: OutreachRole }) {
     const [status, setStatus] = useState<NewsletterSubscriberStatus | 'all'>('all');
     const [search, setSearch] = useState('');
     const [offset, setOffset] = useState(0);
     const { data, isFetching } = useGetNewsletterSubscribersQuery({ listId: list.id, status: status === 'all' ? null : status, search, offset });
     const [unsubscribe] = useUnsubscribeNewsletterSubscriberMutation();
     const [erase] = useDeleteNewsletterSubscriberMutation();

     const act = async (fn: () => Promise<unknown>, done: string) => {
          try {
               await fn();
               toast.success(done);
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     const items = data?.items ?? [];
     const total = data?.total ?? 0;
     return (
          <div className="rounded-lg border border-border bg-bg-raised">
               <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3">
                    <Select aria-label="Status" className="max-w-56" value={status} onChange={(e) => { setStatus(e.target.value as typeof status); setOffset(0); }}>
                         <option value="all">Wszyscy</option>
                         {(Object.keys(STATUS) as NewsletterSubscriberStatus[]).map((s) => (
                              <option key={s} value={s}>{STATUS[s].label}</option>
                         ))}
                    </Select>
                    <Input className="max-w-60" placeholder="Szukaj adresu lub imienia" value={search} onChange={(e) => { setSearch(e.target.value); setOffset(0); }} />
                    <span className="ml-auto text-small tabular-nums text-fg-muted">{total} osób</span>
               </div>
               {isFetching && !data ? (
                    <div className="p-6"><Loader /></div>
               ) : items.length === 0 ? (
                    <EmptyState icon={<Mail />} title="Nikogo tu nie ma" description="Zaimportuj listę albo podłącz formularz zapisu na stronie." className="py-10" />
               ) : (
                    <ul className="divide-y divide-border">
                         {items.map((s) => (
                              <li key={s.id} className="flex items-center gap-3 px-4 py-2">
                                   <div className="min-w-0 flex-1">
                                        <p className="truncate text-body text-fg">{s.email}{s.name ? <span className="text-fg-muted"> · {s.name}</span> : null}</p>
                                        <p className="truncate text-caption text-fg-muted" title={s.consent_text ?? undefined}>
                                             {s.source === 'form' ? 'formularz' : s.source === 'import' ? 'import' : s.source === 'campaign_consent' ? 'zgoda z kampanii' : 'ręcznie'} · {formatDateTime(s.created_at)}{s.consent_text ? ` · zgoda: ${s.consent_text}` : ''}
                                        </p>
                                   </div>
                                   <Badge tone={STATUS[s.status].tone}>{STATUS[s.status].label}</Badge>
                                   {s.status !== 'unsubscribed' && (
                                        <IconButton size="sm" aria-label="Wypisz" icon={<UserMinus />} onClick={() => act(() => unsubscribe({ listId: list.id, workspaceId: list.workspace_id, id: s.id }).unwrap(), 'Wypisano')} />
                                   )}
                                   {can(role, 'admin') && (
                                        <IconButton size="sm" aria-label="Usuń dane osoby" icon={<Trash2 />} onClick={() => act(() => erase({ listId: list.id, workspaceId: list.workspace_id, id: s.id }).unwrap(), 'Usunięto dane')} />
                                   )}
                              </li>
                         ))}
                    </ul>
               )}
               {total > 100 && (
                    <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-2">
                         <span className="text-small tabular-nums text-fg-muted">{offset + 1}-{Math.min(offset + 100, total)} z {total}</span>
                         <Button size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 100))}>Wstecz</Button>
                         <Button size="sm" disabled={offset + 100 >= total} onClick={() => setOffset(offset + 100)}>Dalej</Button>
                    </div>
               )}
          </div>
     );
}

/**
 * Import of addresses that already agreed to the newsletter elsewhere.
 *
 * @param props.list - List.
 * @param props.onDone - Called after a successful import.
 */
function ImportSection({ list, onDone }: { list: NewsletterList; onDone: () => void }) {
     const [text, setText] = useState('');
     const [consent, setConsent] = useState('');
     const [run, { isLoading }] = useImportNewsletterSubscribersMutation();
     const parsed = text.trim() ? parseSubscribers(text) : null;

     const submit = async () => {
          if (!parsed || parsed.errors.length) return;
          try {
               const res = await run({ listId: list.id, workspaceId: list.workspace_id, rows: parsed.rows, consentText: consent }).unwrap();
               const skipped = [res.existing && `${res.existing} już na liście`, res.suppressed && `${res.suppressed} na liście blokad`, res.invalid.length && `${res.invalid.length} błędnych`].filter(Boolean).join(', ');
               toast.success(`Dodano ${res.added}${skipped ? `. Pominięto: ${skipped}` : ''}`);
               setText('');
               onDone();
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     return (
          <section className="flex flex-col gap-4 rounded-lg border border-border bg-bg-raised p-4">
               <Field label="Adresy" htmlFor="nl-import" help="Wklej z arkusza (kolumny email i imię) albo po jednym adresie w linii. Osoby wypisane i z listy blokad zostaną pominięte.">
                    <Textarea id="nl-import" rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder={'email;imię\nanna@example.com;Anna'} />
               </Field>
               <Field label="Skąd pochodzi zgoda" htmlFor="nl-consent" help="Zapiszemy to przy każdej osobie jako dowód zgody. Importuj tylko osoby, które zgodziły się na newsletter.">
                    <Input id="nl-consent" value={consent} onChange={(e) => setConsent(e.target.value)} placeholder="formularz zapisu na heywesele.pl, 2025" />
               </Field>
               <div className="flex items-center justify-between gap-3">
                    <span className="text-small text-fg-muted">{parsed?.errors[0] ?? (parsed ? `${parsed.rows.length} adresów do importu` : '')}</span>
                    <Button variant="primary" onClick={submit} disabled={isLoading || !parsed || parsed.errors.length > 0 || parsed.rows.length === 0 || consent.trim().length < 10}>Importuj</Button>
               </div>
          </section>
     );
}

/**
 * Settings of a list: sender, sites allowed to use the subscribe form, thank-you page, brand look of mails.
 *
 * @param props.list - List.
 */
function ListSettings({ list }: { list: NewsletterList }) {
     const [save, { isLoading }] = useUpdateNewsletterListMutation();
     const [remove] = useDeleteNewsletterListMutation();
     const [form, setForm] = useState({
          name: list.name,
          description: list.description ?? '',
          from_name: list.from_name ?? '',
          from_email: list.from_email ?? '',
          reply_to: list.reply_to ?? '',
          origins: list.allowed_origins.join('\n'),
          confirm_redirect_url: list.confirm_redirect_url ?? '',
          brand_logo_url: list.brand_logo_url ?? '',
          brand_color: list.brand_color ?? '',
          brand_background: list.brand_background ?? '',
     });
     const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

     const submit = async () => {
          try {
               const { origins, ...rest } = form;
               await save({ id: list.id, workspaceId: list.workspace_id, data: { ...rest, allowed_origins: origins.split(/\s+/).filter(Boolean) } }).unwrap();
               toast.success('Zapisano');
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     const [confirming, setConfirming] = useState(false);
     const total = Object.values(list.counts).reduce((a, b) => a + b, 0);

     const drop = async () => {
          try {
               await remove({ id: list.id, workspaceId: list.workspace_id }).unwrap();
               toast.success('Usunięto listę');
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     return (
          <section className="flex flex-col gap-4 rounded-lg border border-border bg-bg-raised p-4">
               <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Nazwa" htmlFor="nl-name"><Input id="nl-name" value={form.name} onChange={set('name')} /></Field>
                    <Field label="Opis" htmlFor="nl-desc"><Input id="nl-desc" value={form.description} onChange={set('description')} placeholder="Porady dla par młodych" /></Field>
                    <Field label="Nadawca (nazwa)" htmlFor="nl-from-name"><Input id="nl-from-name" value={form.from_name} onChange={set('from_name')} placeholder="HeyWesele" /></Field>
                    <Field label="Nadawca (adres)" htmlFor="nl-from" help="Domena musi być zweryfikowana w Resend."><Input id="nl-from" value={form.from_email} onChange={set('from_email')} placeholder="newsletter@heywesele.pl" /></Field>
                    <Field label="Odpowiedzi do" htmlFor="nl-reply"><Input id="nl-reply" value={form.reply_to} onChange={set('reply_to')} placeholder="hej@heywesele.pl" /></Field>
                    <Field label="Strona po potwierdzeniu zapisu" htmlFor="nl-redirect"><Input id="nl-redirect" value={form.confirm_redirect_url} onChange={set('confirm_redirect_url')} placeholder="https://heywesele.pl/dziekujemy" /></Field>
                    <Field label="Logo w mailach" htmlFor="nl-logo" help="Adres https pliku PNG lub JPG (SVG nie wyświetla się w poczcie)."><Input id="nl-logo" value={form.brand_logo_url} onChange={set('brand_logo_url')} placeholder="https://heywesele.pl/email/logo.png" /></Field>
                    <div className="grid grid-cols-2 gap-4">
                         <Field label="Kolor akcentu" htmlFor="nl-color" help="Nagłówki i przyciski."><Input id="nl-color" value={form.brand_color} onChange={set('brand_color')} placeholder="#1F3326" /></Field>
                         <Field label="Kolor tła" htmlFor="nl-bg"><Input id="nl-bg" value={form.brand_background} onChange={set('brand_background')} placeholder="#E9EDE4" /></Field>
                    </div>
               </div>
               <Field label="Strony z formularzem zapisu" htmlFor="nl-origins" help="Po jednej w linii, np. https://heywesele.pl. Tylko te strony mogą zapisywać na listę.">
                    <Textarea id="nl-origins" rows={3} value={form.origins} onChange={set('origins')} />
               </Field>
               <Field label="Formularz zapisu do wklejenia na stronę" htmlFor="nl-snippet" help="Zapis wymaga kliknięcia linku w mailu (double opt-in). Zmień tekst zgody na swój. Strona musi być na liście powyżej.">
                    <Textarea id="nl-snippet" readOnly rows={9} value={formSnippet(list)} onFocus={(e) => e.target.select()} className="font-mono text-small" />
               </Field>
               <div className="flex items-center justify-between gap-3">
                    <Button variant="danger" onClick={() => setConfirming(true)}>Usuń listę</Button>
                    <Button variant="primary" onClick={submit} disabled={isLoading || !form.name.trim()}>Zapisz</Button>
               </div>
               <Dialog
                    open={confirming}
                    onClose={() => setConfirming(false)}
                    title="Usunąć listę?"
                    footer={
                         <>
                              <Button onClick={() => setConfirming(false)}>Anuluj</Button>
                              <Button variant="danger-solid" onClick={drop}>Usuń</Button>
                         </>
                    }
               >
                    <p className="text-body text-fg">Lista &quot;{list.name}&quot; zniknie razem z {total} subskrybentami i wydaniami. Tego nie da się cofnąć.</p>
               </Dialog>
          </section>
     );
}

/**
 * Dialog that creates a list.
 *
 * @param props.workspaceId - Space.
 * @param props.open - Shown.
 * @param props.onClose - Called when closed.
 * @param props.onCreated - Called with the new list id.
 */
function CreateListDialog({ workspaceId, open, onClose, onCreated }: { workspaceId: string; open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
     const [create, { isLoading }] = useCreateNewsletterListMutation();
     const [name, setName] = useState('');

     const submit = async () => {
          try {
               const list = await create({ workspaceId, data: { name } }).unwrap();
               onCreated(list.id);
               setName('');
               onClose();
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     return (
          <Dialog
               open={open}
               onClose={onClose}
               title="Nowa lista"
               footer={
                    <>
                         <Button onClick={onClose}>Anuluj</Button>
                         <Button variant="primary" onClick={submit} disabled={!name.trim() || isLoading}>Utwórz</Button>
                    </>
               }
          >
               <Field label="Nazwa" htmlFor="nl-new-name">
                    <Input id="nl-new-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Pary młode" autoFocus />
               </Field>
          </Dialog>
     );
}
