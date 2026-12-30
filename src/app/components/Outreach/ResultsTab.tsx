'use client';

import type { ReactNode } from 'react';
import { Send } from 'lucide-react';
import { Badge, EmptyState } from '@/components/ui';
import { cn } from '@/lib/utils';
import { useGetOutreachSequenceResultsQuery } from '@/app/store/outreachApi';
import type { OutreachSequence, OutreachSequenceResults, OutreachSequenceStatus } from '@/app/types/outreachTypes';
import Loader from '@/app/components/Loader';
import { BEFORE_START_TEXT, EVENT_VIEW, GROUP_VIEWS, barSegments, beforeStart, formatEndDay, formatWhen } from './resultsView';

/**
 * Card of the results tab.
 *
 * @param props.title - Heading.
 * @param props.note - Optional text on the right of the heading.
 * @param props.className - Extra classes.
 * @param props.children - Content.
 */
function ResultsCard({ title, note, className, children }: { title: string; note?: ReactNode; className?: string; children: ReactNode }) {
     return (
          <section className={cn('rounded-lg border border-border bg-bg-raised', className)}>
               <div className="flex items-center gap-2 border-b border-border px-4 py-3">
                    <h2 className="min-w-0 flex-1 text-body font-medium text-fg">{title}</h2>
                    {note && <span className="text-small tabular-nums text-fg-muted">{note}</span>}
               </div>
               {children}
          </section>
     );
}

/**
 * Results of a campaign: how many recipients were mailed and what state each
 * is in, what happened, and which mails go next. Before the start it shows one
 * sentence and no numbers. Presentational, so it renders without the store.
 *
 * @param props.status - Campaign status.
 * @param props.data - Results from the server, once loaded.
 * @param props.now - Current time, for "dziś" and "jutro".
 * @param props.timeZone - Zone of the shown times; the browser's when left out.
 */
export function ResultsTabView({ status, data, now, timeZone }: { status: OutreachSequenceStatus; data: OutreachSequenceResults | undefined; now: Date; timeZone?: string }): ReactNode {
     if (beforeStart(status)) return <EmptyState icon={<Send />} title="Kampania jeszcze nie ruszyła" description={BEFORE_START_TEXT} className="py-10" />;
     if (!data) return <div className="p-6"><Loader /></div>;
     const { results, events, upcoming, today, senders } = data;
     const hours = senders ? `${senders.start_hour}:00–${senders.end_hour}:00` : '';

     return (
          <div className="flex flex-col gap-6">
               <section className="flex flex-col gap-4 rounded-lg border border-border bg-bg-raised p-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                         <h2 className="text-heading text-fg">
                              Wysłane {results.sent} z {results.total}
                         </h2>
                         {results.last_date && <p className="text-small text-fg-muted">Koniec {formatEndDay(results.last_date)}</p>}
                    </div>
                    <div role="img" aria-label={`Wysłane ${results.sent} z ${results.total}`} className="flex h-3 gap-0.5 overflow-hidden rounded-sm bg-bg-active">
                         {barSegments(results).map((s) => (
                              <span key={s.group} title={`${s.label}: ${s.count}`} className={cn('h-full min-w-1', s.color)} style={{ width: `${s.percent}%` }} />
                         ))}
                    </div>
                    <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:flex sm:flex-wrap sm:gap-x-8">
                         {GROUP_VIEWS.map((g) => (
                              <div key={g.group} className="flex flex-col-reverse">
                                   <dt className="flex items-center gap-1.5 text-small text-fg-muted">
                                        <span aria-hidden className={cn('size-2 shrink-0 rounded-full', g.dot)} />
                                        {g.label}
                                   </dt>
                                   <dd className="text-heading tabular-nums text-fg">{results.groups[g.group]}</dd>
                              </div>
                         ))}
                    </dl>
               </section>

               <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                    <ResultsCard title="Co się wydarzyło">
                         {events.length === 0 ? (
                              <p className="px-4 py-6 text-small text-fg-muted">Jeszcze nikt nie odpowiedział. Odpowiedzi, wypisy i odbicia pojawią się tutaj.</p>
                         ) : (
                              <table className="w-full table-fixed text-left text-body">
                                   <thead className="text-caption text-fg-muted">
                                        <tr className="border-b border-border">
                                             <th scope="col" className="px-4 py-2 font-medium sm:w-1/4">Firma</th>
                                             <th scope="col" className="hidden px-4 py-2 font-medium sm:table-cell">Zdarzenie</th>
                                             <th scope="col" className="w-32 px-4 py-2 text-right font-medium sm:text-left">Stan</th>
                                             <th scope="col" className="hidden w-28 px-4 py-2 text-right font-medium sm:table-cell">Kiedy</th>
                                        </tr>
                                   </thead>
                                   <tbody className="divide-y divide-border">
                                        {events.map((e) => {
                                             const view = EVENT_VIEW[e.kind];
                                             return (
                                                  <tr key={e.enrollment_id}>
                                                       <th scope="row" className="px-4 py-2.5 font-normal text-fg">
                                                            <span className="block truncate">{e.company}</span>
                                                            <span className="block truncate text-caption text-fg-muted sm:hidden">{e.snippet || view.event}</span>
                                                       </th>
                                                       <td className="hidden px-4 py-2.5 text-fg-muted sm:table-cell">
                                                            <span className="block truncate" title={e.snippet ?? undefined}>
                                                                 {view.event}
                                                                 {e.snippet ? `: ${e.snippet}` : ''}
                                                            </span>
                                                       </td>
                                                       <td className="px-4 py-2.5 text-right sm:text-left">
                                                            <Badge tone={view.tone}>{view.state}</Badge>
                                                            <span className="mt-0.5 block whitespace-nowrap text-caption tabular-nums text-fg-muted sm:hidden">{formatWhen(e.at, now, timeZone)}</span>
                                                       </td>
                                                       <td className="hidden whitespace-nowrap px-4 py-2.5 text-right text-small tabular-nums text-fg-muted sm:table-cell">{formatWhen(e.at, now, timeZone)}</td>
                                                  </tr>
                                             );
                                        })}
                                   </tbody>
                              </table>
                         )}
                    </ResultsCard>

                    <ResultsCard title="Następne maile" note={senders ? `dziś ${today.sent} z ${today.limit}` : undefined}>
                         {upcoming.length === 0 ? (
                              <p className="px-4 py-6 text-small text-fg-muted">{status === 'paused' ? 'Kampania jest wstrzymana. Wznów wysyłkę, żeby maile wychodziły dalej.' : 'Nic nie czeka na wysyłkę.'}</p>
                         ) : (
                              <ul className="divide-y divide-border">
                                   {upcoming.map((u) => (
                                        <li key={u.enrollment_id} className="flex items-center gap-4 px-4 py-2.5 text-body">
                                             <span className="w-24 shrink-0 text-small tabular-nums text-fg-muted">{u.at ? formatWhen(u.at, now, timeZone) : 'w kolejce'}</span>
                                             <span className="min-w-0 truncate text-fg">{u.company}</span>
                                        </li>
                                   ))}
                              </ul>
                         )}
                         {senders && (
                              <p className="border-t border-border px-4 py-3 text-small text-fg-muted">
                                   Wychodzą z {senders.addresses.join(', ')} w godz. {hours}.
                              </p>
                         )}
                    </ResultsCard>
               </div>
          </div>
     );
}

/**
 * Results tab of a campaign, loaded from the server on every visit.
 *
 * @param props.sequence - Campaign.
 */
export default function ResultsTab({ sequence }: { sequence: OutreachSequence }) {
     const started = !beforeStart(sequence.status);
     const { data } = useGetOutreachSequenceResultsQuery(sequence.id, { skip: !started, refetchOnMountOrArgChange: true });
     return <ResultsTabView status={sequence.status} data={data} now={new Date()} />;
}
