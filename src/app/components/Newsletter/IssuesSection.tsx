'use client';

import { useEffect, useState } from 'react';
import { ChevronLeft, Newspaper, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge, Button, Dialog, EmptyState, Field, IconButton, Input, Textarea } from '@/components/ui';
import {
     useCreateNewsletterIssueMutation,
     useDeleteNewsletterIssueMutation,
     useGetNewsletterIssueQuery,
     useGetNewsletterIssuesQuery,
     usePreviewNewsletterIssueQuery,
     useSendNewsletterIssueMutation,
     useSendNewsletterTestMutation,
     useUpdateNewsletterIssueMutation,
} from '@/app/store/newsletterApi';
import type { NewsletterIssueStatus, NewsletterIssueSummary, NewsletterList } from '@/app/types/newsletterTypes';
import Loader from '@/app/components/Loader';
import { errorText, formatDateTime } from '@/app/components/Outreach/shared';

/** Polish labels and badge tones of issue statuses. */
const ISSUE_STATUS: Record<NewsletterIssueStatus, { label: string; tone: 'accent' | 'warning' | 'outline' | 'danger' }> = {
     draft: { label: 'szkic', tone: 'outline' },
     sending: { label: 'wysyła się', tone: 'warning' },
     sent: { label: 'wysłane', tone: 'accent' },
     failed: { label: 'błąd', tone: 'danger' },
};

/**
 * One line of numbers for an issue: sent, delivered, bounces, spam reports, unsubscribes.
 *
 * @param issue - Issue summary.
 * @returns Text such as "120 wysłanych · 118 dostarczonych · 1 odbicie · 0,8% wypisów".
 */
export function issueStats(issue: Pick<NewsletterIssueSummary, 'deliveries' | 'unsubscribes'>): string {
     const d = issue.deliveries;
     const sent = d.sent + d.delivered + d.bounced + d.complained;
     const pct = (n: number) => (sent ? `${((n / sent) * 100).toLocaleString('pl-PL', { maximumFractionDigits: 1 })}%` : '0%');
     return [
          `${sent} wysłanych`,
          `${d.delivered} dostarczonych`,
          `odbicia ${d.bounced}`,
          `spam ${d.complained}`,
          `wypisy ${issue.unsubscribes} (${pct(issue.unsubscribes)})`,
          d.failed ? `błędy ${d.failed}` : '',
     ]
          .filter(Boolean)
          .join(' · ');
}

/**
 * Issues of a list: list of issues, or the editor of one.
 *
 * @param props.list - List.
 */
export default function IssuesSection({ list }: { list: NewsletterList }) {
     const [openId, setOpenId] = useState<string | null>(null);
     if (openId) return <IssueEditor list={list} id={openId} onBack={() => setOpenId(null)} />;
     return <IssueList list={list} onOpen={setOpenId} />;
}

/**
 * Issues with their numbers, newest first.
 *
 * @param props.list - List.
 * @param props.onOpen - Opens an issue.
 */
function IssueList({ list, onOpen }: { list: NewsletterList; onOpen: (id: string) => void }) {
     const { data: issues = [], isLoading } = useGetNewsletterIssuesQuery(list.id, { pollingInterval: 15_000 });
     const [create, { isLoading: creating }] = useCreateNewsletterIssueMutation();
     const [subject, setSubject] = useState('');
     const [dialog, setDialog] = useState(false);

     const submit = async () => {
          try {
               const { id } = await create({ listId: list.id, subject }).unwrap();
               setDialog(false);
               setSubject('');
               onOpen(id);
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     if (isLoading) return <Loader />;
     return (
          <div className="flex flex-col gap-3">
               <div className="flex justify-end">
                    <Button variant="primary" leadingIcon={<Plus />} onClick={() => setDialog(true)}>Nowe wydanie</Button>
               </div>
               {issues.length === 0 ? (
                    <EmptyState icon={<Newspaper />} title="Brak wydań" description="Wydanie to jeden mail do całej listy. Najpierw wyślij test do siebie." />
               ) : (
                    <ul className="divide-y divide-border rounded-lg border border-border bg-bg-raised">
                         {issues.map((i) => {
                              const d = i.deliveries;
                              const total = Object.values(d).reduce((a, b) => a + b, 0);
                              return (
                                   <li key={i.id}>
                                        <button type="button" onClick={() => onOpen(i.id)} className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left hover:bg-bg-hover">
                                             <div className="min-w-0 flex-1">
                                                  <p className="truncate text-body text-fg">{i.subject}</p>
                                                  <p className="text-small text-fg-muted">{i.sent_at ? `wysłane ${formatDateTime(i.sent_at)}` : `utworzone ${formatDateTime(i.created_at)}`}{i.last_error ? ` · ${i.last_error}` : ''}</p>
                                             </div>
                                             {total > 0 && <span className="text-small tabular-nums text-fg-muted">{issueStats(i)}</span>}
                                             <Badge tone={ISSUE_STATUS[i.status].tone}>{ISSUE_STATUS[i.status].label}</Badge>
                                        </button>
                                   </li>
                              );
                         })}
                    </ul>
               )}
               <Dialog
                    open={dialog}
                    onClose={() => setDialog(false)}
                    title="Nowe wydanie"
                    footer={
                         <>
                              <Button onClick={() => setDialog(false)}>Anuluj</Button>
                              <Button variant="primary" onClick={submit} disabled={!subject.trim() || creating}>Utwórz</Button>
                         </>
                    }
               >
                    <Field label="Temat maila" htmlFor="nl-issue-subject">
                         <Input id="nl-issue-subject" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="5 pomysłów na zdjęcia od gości" autoFocus />
                    </Field>
               </Dialog>
          </div>
     );
}

/**
 * Editor of one issue: subject, preview text, Markdown body, live preview, test and send.
 *
 * @param props.list - List.
 * @param props.id - Issue.
 * @param props.onBack - Back to the list of issues.
 */
function IssueEditor({ list, id, onBack }: { list: NewsletterList; id: string; onBack: () => void }) {
     const { data: issue } = useGetNewsletterIssueQuery({ listId: list.id, id }, { pollingInterval: 10_000 });
     const [rev, setRev] = useState(0);
     const { data: preview } = usePreviewNewsletterIssueQuery({ listId: list.id, id, rev });
     const [save, { isLoading: saving }] = useUpdateNewsletterIssueMutation();
     const [remove] = useDeleteNewsletterIssueMutation();
     const [sendTest, { isLoading: testing }] = useSendNewsletterTestMutation();
     const [send, { isLoading: sending }] = useSendNewsletterIssueMutation();
     const [form, setForm] = useState({ subject: '', preheader: '', body: '' });
     const [loadedId, setLoadedId] = useState<string | null>(null);
     const [confirming, setConfirming] = useState(false);

     useEffect(() => {
          if (issue && loadedId !== issue.id) {
               setForm({ subject: issue.subject, preheader: issue.preheader ?? '', body: issue.body });
               setLoadedId(issue.id);
          }
     }, [issue, loadedId]);

     if (!issue) return <Loader />;
     const editable = issue.status === 'draft';
     const dirty = editable && (form.subject !== issue.subject || form.preheader !== (issue.preheader ?? '') || form.body !== issue.body);

     const persist = async (): Promise<boolean> => {
          if (!dirty) return true;
          try {
               await save({ listId: list.id, id, data: form }).unwrap();
               setRev((r) => r + 1);
               return true;
          } catch (err) {
               toast.error(errorText(err));
               return false;
          }
     };

     const run = async (fn: () => Promise<string>) => {
          if (!(await persist())) return;
          try {
               toast.success(await fn());
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     const d = issue.deliveries;
     return (
          <div className="flex flex-col gap-4">
               <div className="flex flex-wrap items-center gap-3">
                    <Button variant="ghost" leadingIcon={<ChevronLeft />} onClick={onBack}>Wydania</Button>
                    <Badge tone={ISSUE_STATUS[issue.status].tone}>{ISSUE_STATUS[issue.status].label}</Badge>
                    {issue.status !== 'draft' && <span className="text-small tabular-nums text-fg-muted">{issueStats(issue)}{d.queued ? ` · w kolejce ${d.queued}` : ''}</span>}
                    {editable && <IconButton className="ml-auto" size="sm" aria-label="Usuń szkic" icon={<Trash2 />} onClick={() => remove({ listId: list.id, id }).unwrap().then(onBack, (err) => toast.error(errorText(err)))} />}
               </div>
               {issue.last_error && <p className="rounded-md bg-danger-soft px-3 py-2 text-small text-danger">{issue.last_error}</p>}
               <div className="grid gap-4 lg:grid-cols-2">
                    <section className="flex flex-col gap-4 rounded-lg border border-border bg-bg-raised p-4">
                         <Field label="Temat" htmlFor="nl-subject"><Input id="nl-subject" value={form.subject} disabled={!editable} onChange={(e) => setForm({ ...form, subject: e.target.value })} /></Field>
                         <Field label="Tekst podglądu w skrzynce" htmlFor="nl-preheader" help="Krótkie zdanie widoczne obok tematu."><Input id="nl-preheader" value={form.preheader} disabled={!editable} onChange={(e) => setForm({ ...form, preheader: e.target.value })} /></Field>
                         <Field label="Treść" htmlFor="nl-body" help="# nagłówek, **pogrubienie**, *kursywa*, - lista, [tekst](https://link). Stopkę z linkiem wypisu dodajemy sami.">
                              <Textarea id="nl-body" rows={16} value={form.body} disabled={!editable} onChange={(e) => setForm({ ...form, body: e.target.value })} className="font-mono text-small" />
                         </Field>
                         {editable && (
                              <div className="flex flex-wrap justify-end gap-2">
                                   <Button onClick={() => void persist().then((ok) => ok && toast.success('Zapisano'))} disabled={!dirty || saving}>Zapisz</Button>
                                   <Button onClick={() => run(async () => `Test wysłany na ${(await sendTest({ listId: list.id, id }).unwrap()).to}`)} disabled={testing}>Wyślij test do mnie</Button>
                                   <Button variant="primary" onClick={() => void persist().then((ok) => ok && setConfirming(true))} disabled={!form.body.trim()}>Wyślij do listy</Button>
                              </div>
                         )}
                         {issue.status === 'failed' && (
                              <div className="flex justify-end">
                                   <Button variant="primary" onClick={() => run(async () => `Wznowiono, w kolejce ${(await send({ listId: list.id, id, workspaceId: list.workspace_id }).unwrap()).queued} nowych`)} disabled={sending}>Wznów wysyłkę</Button>
                              </div>
                         )}
                    </section>
                    <section className="flex min-h-[480px] flex-col overflow-hidden rounded-lg border border-border bg-bg-raised">
                         <p className="border-b border-border px-4 py-2 text-small text-fg-muted">Podgląd{preview ? ` · trafi do ${preview.recipients} osób` : ''}{dirty ? ' · zapisz, żeby odświeżyć' : ''}</p>
                         {preview ? <iframe title="Podgląd wydania" sandbox="" srcDoc={preview.html} className="h-full min-h-[440px] w-full flex-1 bg-white" /> : <Loader />}
                    </section>
               </div>
               <Dialog
                    open={confirming}
                    onClose={() => setConfirming(false)}
                    title="Wysłać wydanie?"
                    footer={
                         <>
                              <Button onClick={() => setConfirming(false)}>Anuluj</Button>
                              <Button
                                   variant="primary"
                                   disabled={sending}
                                   onClick={async () => {
                                        try {
                                             const res = await send({ listId: list.id, id, workspaceId: list.workspace_id }).unwrap();
                                             toast.success(`Wysyłka ruszyła: ${res.queued} osób`);
                                             setConfirming(false);
                                        } catch (err) {
                                             toast.error(errorText(err));
                                        }
                                   }}
                              >
                                   Wyślij
                              </Button>
                         </>
                    }
               >
                    <p className="text-body text-fg">&quot;{form.subject}&quot; trafi do {preview?.recipients ?? 0} osób z listy {list.name}. Wysłanego wydania nie da się cofnąć ani zmienić.</p>
               </Dialog>
          </div>
     );
}
