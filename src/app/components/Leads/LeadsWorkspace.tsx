'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useGetCrmCompaniesQuery, useGetCrmDealsQuery } from '@/app/store/apiSlice';
import { useLeadActions } from '@/app/hooks/useLeadActions';
import { useSelectionParam } from '@/app/hooks/useSelectionParam';
import CompanyForm from '@/app/components/CRM/CompanyForm';
import { QuickAddDialog } from '@/app/components/QuickAdd/QuickAddDialog';
import { ListGroup, ListRow, ListSheet, ListTitle, SheetEmpty, SheetLoading } from '@/components/layout';
import { Button, Input, SegmentedControl } from '@/components/ui';
import type { CrmDeal, CrmDealStage } from '@/app/types/crmTypes';
import { dealPerson, groupLeads, isLeadDue, leadTime } from '@/lib/leads';
import { LeadAutomation } from './LeadAutomation';
import { LeadSheet } from './LeadSheet';
import { LeadStages } from './LeadStages';
import { LostDialog } from './LostDialog';

/** Ways to look at leads. */
type LeadsView = 'queue' | 'stages' | 'firms' | 'auto';

const VIEWS: Array<{ value: LeadsView; label: string }> = [
     { value: 'queue', label: 'Kolejka' },
     { value: 'stages', label: 'Etapy' },
     { value: 'firms', label: 'Firmy' },
     { value: 'auto', label: 'Automat' },
];

/** "Leady": the queue by date of the next step, the board of stages, the list of companies and the automatic messages. */
export function LeadsWorkspace() {
     const params = useSearchParams();
     const router = useRouter();
     const view = (VIEWS.find((v) => v.value === params.get('view'))?.value ?? 'queue') as LeadsView;
     const { selected, select, close } = useSelectionParam('deal');
     const { data: deals = [], isLoading } = useGetCrmDealsQuery(undefined, { pollingInterval: 60_000 });
     const actions = useLeadActions();
     const [adding, setAdding] = useState(false);
     const [losing, setLosing] = useState<CrmDeal | null>(null);

     const groups = useMemo(() => groupLeads(deals), [deals]);
     const current = deals.find((d) => d.id === selected) ?? (selected ? null : groups[0]?.deals[0]) ?? null;
     const setView = (next: LeadsView) => router.push(next === 'queue' ? '/crm' : `/crm?view=${next}`);
     const move = (deal: CrmDeal, stage: CrmDealStage) => (stage === 'lost' ? setLosing(deal) : actions.setStage(deal, stage));

     const views = <SegmentedControl<LeadsView> aria-label="Widok leadów" value={view} onChange={setView} options={VIEWS} />;
     const addLead = (
          <Button variant="primary" onClick={() => setAdding(true)}>
               Nowy lead
          </Button>
     );

     return (
          <>
               {view === 'queue' && (
                    <ListSheet
                         sheetKey={current?.id}
                         label="Leady"
                         backLabel="Leady"
                         open={!!selected && !!current}
                         onBack={close}
                         loading={isLoading}
                         header={
                              <>
                                   <ListTitle aside={addLead}>Leady</ListTitle>
                                   {views}
                              </>
                         }
                         sheet={current ? <LeadSheet key={current.id} deal={current} actions={actions} onLost={setLosing} /> : isLoading ? <SheetLoading /> : <SheetEmpty title={selected ? 'Nie ma takiego leada' : 'Nie ma otwartych leadów'}>{selected ? 'Mógł zostać usunięty.' : 'Nowe zapytania ze stron pojawią się tu same.'}</SheetEmpty>}
                    >
                         {groups.map((group) => (
                              <ListGroup key={group.id} title={group.title} count={group.deals.length} warning={group.id === 'none'}>
                                   {group.deals.map((deal) => {
                                        const time = leadTime(deal);
                                        const person = dealPerson(deal);
                                        return <ListRow key={deal.id} title={person} subtitle={deal.title === person ? (deal.next_step ?? '') : deal.title} time={time.label} late={time.late} waiting={isLeadDue(deal)} selected={current?.id === deal.id} onSelect={() => select(deal.id)} />;
                                   })}
                              </ListGroup>
                         ))}
                    </ListSheet>
               )}
               {view !== 'queue' && (
                    <div className="flex h-dvh flex-col max-md:pb-[var(--tabbar-space)] md:p-3 md:pl-0">
                         <div className="flex min-h-0 flex-1 flex-col bg-bg-surface md:rounded-lg">
                              {view === 'stages' && (
                                   <>
                                        <WorkspaceHeader views={views} action={addLead} />
                                        <LeadStages deals={deals} onOpen={(deal) => router.push(`/crm?deal=${deal.id}`)} onMove={move} />
                                   </>
                              )}
                              {view === 'firms' && <CompanyTable views={views} />}
                              {view === 'auto' && (
                                   <>
                                        <WorkspaceHeader views={views} action={null} />
                                        <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-7 pb-10 md:px-7">
                                             <LeadAutomation />
                                        </div>
                                   </>
                              )}
                         </div>
                    </div>
               )}
               <QuickAddDialog open={adding} kind="lead" onClose={() => setAdding(false)} />
               <LostDialog
                    person={losing ? dealPerson(losing) : null}
                    onCancel={() => setLosing(null)}
                    onConfirm={(reason) => {
                         if (losing) actions.log(losing, 'not_for_us', undefined, reason);
                         setLosing(null);
                    }}
               />
          </>
     );
}

/** Title, view switch and the main action above a full-width view. */
function WorkspaceHeader({ views, action }: { views: React.ReactNode; action: React.ReactNode }) {
     return (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 px-5 pt-[calc(20px+env(safe-area-inset-top))] md:px-7 md:pt-6">
               <h1 className="text-title text-fg max-md:text-[34px] max-md:leading-[40px]">Leady</h1>
               <div className="max-md:order-last max-md:w-full md:mr-auto md:ml-2">{views}</div>
               {action}
          </div>
     );
}

/** Table of companies; a row opens the company's page. */
function CompanyTable({ views }: { views: React.ReactNode }) {
     const { data: companies = [], isLoading } = useGetCrmCompaniesQuery();
     const [query, setQuery] = useState('');
     const [adding, setAdding] = useState(false);
     const term = query.trim().toLowerCase();
     const rows = companies.filter((c) => !term || [c.name, c.domain, c.phone, c.email, c.nip].some((v) => v?.toLowerCase().includes(term)));

     return (
          <>
               <WorkspaceHeader
                    views={views}
                    action={
                         <Button variant="primary" onClick={() => setAdding(true)}>
                              Nowa firma
                         </Button>
                    }
               />
               <div className="px-5 pt-4 md:px-7">
                    <Input value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Szukaj firmy" placeholder="Nazwa, telefon, NIP" className="max-w-sm" />
               </div>
               <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 md:px-7">
                    <table className="w-full table-fixed border-collapse text-left">
                         <thead>
                              <tr className="border-b-2 border-fg">
                                   <th className="py-2 pr-3 font-semibold">Firma lub osoba</th>
                                   <th className="py-2 pr-3 font-semibold max-md:hidden">Branża</th>
                                   <th className="w-[38%] py-2 pr-3 font-semibold md:w-[22%]">Telefon</th>
                                   <th className="w-20 py-2 text-right font-semibold max-md:hidden">Szanse</th>
                              </tr>
                         </thead>
                         <tbody>
                              {rows.map((c) => (
                                   <tr key={c.id} className="h-[52px] border-b border-border">
                                        <td className="truncate pr-3">
                                             <Link href={`/crm/companies/${c.id}`} className="font-medium text-fg hover:underline">
                                                  {c.name}
                                             </Link>
                                        </td>
                                        <td className="truncate pr-3 text-fg-muted max-md:hidden">{c.industry}</td>
                                        <td className="truncate pr-3 tabular-nums">{c.phone && <a href={`tel:${c.phone.replace(/[^\d+]/g, '')}`}>{c.phone}</a>}</td>
                                        <td className="text-right tabular-nums max-md:hidden">{c.deal_count ?? 0}</td>
                                   </tr>
                              ))}
                         </tbody>
                    </table>
                    {!isLoading && rows.length === 0 && <p className="py-8 text-fg-muted">{term ? 'Żadna firma nie pasuje do tych słów.' : 'Nie ma jeszcze żadnej firmy.'}</p>}
               </div>
               <CompanyForm isOpen={adding} onClose={() => setAdding(false)} />
          </>
     );
}
