'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import Loader from '@/app/components/Loader';
import { useGetCrmActivitiesQuery, useGetCrmDealsQuery, useGetCrmExchangeRatesQuery } from '@/app/store/apiSlice';
import { STAGE_LABELS } from '@/app/types/crmTypes';
import { EmptyState, SegmentedControl, Select } from '@/components/ui';
import { summarizeDeals } from '@/lib/crm-summary';
import { formatRelativeDate } from '@/lib/format-date';

/** Days covered by a choice; 0 is everything. */
const PERIODS = [
     { value: '0', label: 'Wszystko' },
     { value: '7', label: '7 dni' },
     { value: '30', label: '30 dni' },
     { value: '90', label: '90 dni' },
     { value: '365', label: 'Rok' },
];

const RECENT = 10;

/**
 * @param value - Amount in PLN.
 * @returns For example "62 988 zł".
 */
const money = (value: number) => `${new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 0 }).format(value)} zł`;

/** Summary of the leads: value in progress, result and stages, with the latest contacts. */
export default function CrmDashboard() {
     const { t } = useTranslation();
     const { data: deals = [], isLoading: dealsLoading } = useGetCrmDealsQuery();
     const { data: rates = [], isLoading: ratesLoading } = useGetCrmExchangeRatesQuery();
     const { data: activities = [] } = useGetCrmActivitiesQuery({});
     const [period, setPeriod] = useState('0');
     const [source, setSource] = useState('');

     // Refreshes the exchange rates stored on the server
     useEffect(() => {
          fetch('/api/crm/exchange-rates').catch(() => undefined);
     }, []);

     const since = useMemo(() => {
          if (period === '0') return 0;
          const start = new Date();
          start.setHours(0, 0, 0, 0);
          return start.setDate(start.getDate() - Number(period));
     }, [period]);
     const sources = useMemo(() => [...new Set(deals.flatMap((deal) => deal.source ?? []))].sort(), [deals]);
     const chosen = useMemo(() => deals.filter((deal) => (!deal.created_at || new Date(deal.created_at).getTime() >= since) && (!source || deal.source === source)), [deals, since, source]);
     const summary = useMemo(() => summarizeDeals(chosen, rates), [chosen, rates]);
     const recent = useMemo(() => activities.filter((a) => new Date(a.date).getTime() >= since).sort((a, b) => b.date.localeCompare(a.date)).slice(0, RECENT), [activities, since]);

     if (dealsLoading || ratesLoading) return <Loader />;
     if (deals.length === 0) return <EmptyState title="Nie ma jeszcze leadów" description="Gdy pojawi się pierwszy, zobaczysz tu wartość i etapy." />;

     const figures = [
          { label: 'W toku', value: money(summary.openValue) },
          { label: 'Otwarte leady', value: String(summary.openCount) },
          { label: 'Wygrane', value: String(summary.wonCount) },
          { label: 'Skuteczność', value: summary.winRate === null ? 'Brak' : `${Math.round(summary.winRate)}%` },
     ];

     return (
          <div className="flex max-w-[1040px] flex-col gap-6">
               <div className="flex flex-wrap items-center gap-3">
                    <SegmentedControl aria-label="Okres" value={period} onChange={setPeriod} options={PERIODS} />
                    <Select aria-label="Źródło" wrapperClassName="w-52" value={source} onChange={(e) => setSource(e.target.value)}>
                         <option value="">Wszystkie źródła</option>
                         {sources.map((s) => (
                              <option key={s} value={s}>
                                   {s}
                              </option>
                         ))}
                    </Select>
               </div>
               <dl className="grid grid-cols-2 gap-x-6 gap-y-5 rounded-xl bg-bg-surface px-5 py-5 md:grid-cols-4 md:px-7">
                    {figures.map((figure) => (
                         <div key={figure.label} className="flex flex-col">
                              <dt className="text-fg-muted">{figure.label}</dt>
                              <dd className="text-[22px] leading-7 font-semibold text-fg tabular-nums">{figure.value}</dd>
                         </div>
                    ))}
               </dl>
               <div className="grid gap-6 lg:grid-cols-2">
                    <section className="rounded-xl bg-bg-surface px-5 py-5 md:px-7">
                         <h2 className="text-heading text-fg">Etapy</h2>
                         <ul className="mt-2">
                              {summary.stages.map((row) => (
                                   <li key={row.stage} className="flex min-h-11 items-center gap-4 border-b border-border text-fg tabular-nums last:border-b-0">
                                        <span className="min-w-0 flex-1">{STAGE_LABELS[row.stage]}</span>
                                        <span className="text-fg-muted">{row.count}</span>
                                        <span className="w-28 text-right font-medium">{money(row.value)}</span>
                                   </li>
                              ))}
                         </ul>
                    </section>
                    <section className="rounded-xl bg-bg-surface px-5 py-5 md:px-7">
                         <h2 className="text-heading text-fg">Ostatnie kontakty</h2>
                         {recent.length === 0 && <p className="mt-2 text-fg-muted">W tym okresie nie było kontaktów.</p>}
                         <ul className="mt-2">
                              {recent.map((activity) => {
                                   const lead = deals.find((deal) => deal.id === activity.deal_id);
                                   const text = activity.subject ?? t(`crm.activityTypes.${activity.type}`);
                                   return (
                                        <li key={activity.id} className="flex min-h-11 items-center gap-4 border-b border-border py-1.5 last:border-b-0">
                                             <span className="min-w-0 flex-1">
                                                  {lead ? (
                                                       <Link href={`/crm/deals/${lead.id}`} className="block truncate font-medium text-fg hover:underline">
                                                            {lead.company?.name ?? lead.title}
                                                       </Link>
                                                  ) : null}
                                                  <span className="block truncate text-small text-fg-muted">{text}</span>
                                             </span>
                                             <span className="shrink-0 text-small text-fg-muted">{formatRelativeDate(activity.date)}</span>
                                        </li>
                                   );
                              })}
                         </ul>
                    </section>
               </div>
          </div>
     );
}
