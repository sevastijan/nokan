'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Newspaper, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Badge, Button, Dialog, EmptyState, Field, Input } from '@/components/ui';
import { useCreateNewsletterIssueMutation, useGetNewsletterIssuesQuery } from '@/app/store/newsletterApi';
import type { NewsletterIssueStatus, NewsletterIssueSummary, NewsletterList } from '@/app/types/newsletterTypes';
import Loader from '@/app/components/Loader';
import { errorText, formatDateTime } from '@/app/components/Outreach/shared';
import { formatWarsaw } from '@/lib/warsawTime';

/** Polish labels and badge tones of issue statuses. */
export const ISSUE_STATUS: Record<NewsletterIssueStatus, { label: string; tone: 'accent' | 'warning' | 'outline' | 'danger' }> = {
     draft: { label: 'szkic', tone: 'outline' },
     scheduled: { label: 'zaplanowane', tone: 'warning' },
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
 * @param issue - Issue summary.
 * @returns When it was sent, when it is planned for (Polish time) or when it was created.
 */
export function issueWhen(issue: Pick<NewsletterIssueSummary, 'sent_at' | 'scheduled_at' | 'created_at'>): string {
     if (issue.sent_at) return `wysłane ${formatDateTime(issue.sent_at)}`;
     if (issue.scheduled_at) return `wyjdzie ${formatWarsaw(new Date(issue.scheduled_at))} czasu polskiego`;
     return `utworzone ${formatDateTime(issue.created_at)}`;
}

/**
 * @param list - List of the issue.
 * @param issueId - Issue.
 * @returns Address of the issue's own page.
 */
export function issueHref(list: Pick<NewsletterList, 'id' | 'workspace_id'>, issueId: string): string {
     return `/outreach/${list.workspace_id}/newsletter/${list.id}/issues/${issueId}`;
}

/**
 * Issues of a list. An issue opens on its own page.
 *
 * @param props.list - List.
 */
export default function IssuesSection({ list }: { list: NewsletterList }) {
     const router = useRouter();
     return <IssueList list={list} onOpen={(id) => router.push(issueHref(list, id))} />;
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
                                                  <p className="text-small text-fg-muted">{issueWhen(i)}{i.last_error ? ` · ${i.last_error}` : ''}</p>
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
