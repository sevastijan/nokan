'use client';

import { useMemo, useState } from 'react';
import { ChevronDown, ClipboardPaste, Plus, Search, UserPlus } from 'lucide-react';
import { Button, EmptyState, Input, SegmentedControl } from '@/components/ui';
import { useGetOutreachEnrollmentsQuery } from '@/app/store/outreachApi';
import type { OutreachSequence } from '@/app/types/outreachTypes';
import Loader from '@/app/components/Loader';
import ActionMenu from './ActionMenu';
import RecipientDetail from './RecipientDetail';
import RecipientsTable from './RecipientsTable';
import { CrmPicker, PasteImport } from './RecipientDialogs';
import { fieldLabel, annotateRecipients, campaignFields, filterCounts, filterRecipients, pageOf, PAGE_SIZE, type RecipientFilter } from './recipientFields';

/** Filters in display order. */
const FILTERS: Array<{ value: RecipientFilter; label: string }> = [
     { value: 'all', label: 'Wszyscy' },
     { value: 'missing', label: 'Do uzupełnienia' },
     { value: 'blocked', label: 'Zablokowani' },
];

/**
 * Recipients tab of a campaign: filters with counts, search, a table paged by
 * 14 rows and the panel of the selected company (full screen on a phone).
 *
 * @param props.workspaceId - Space.
 * @param props.sequence - Campaign.
 * @param props.editable - Whether the caller is a sender or admin and the campaign is not archived.
 */
export default function RecipientsTab({ workspaceId, sequence, editable }: { workspaceId: string; sequence: OutreachSequence; editable: boolean }) {
     const { data: rows = [], isLoading } = useGetOutreachEnrollmentsQuery(sequence.id);
     const [filter, setFilter] = useState<RecipientFilter>('all');
     const [query, setQuery] = useState('');
     const [page, setPage] = useState(0);
     const [selectedId, setSelectedId] = useState<string | null>(null);
     const [dialog, setDialog] = useState<'crm' | 'paste' | null>(null);

     const annotated = useMemo(() => annotateRecipients(sequence.steps, rows), [sequence.steps, rows]);
     const fields = useMemo(() => campaignFields(sequence.steps, rows), [sequence.steps, rows]);
     const counts = useMemo(() => filterCounts(annotated), [annotated]);
     const visible = useMemo(() => filterRecipients(annotated, filter, query), [annotated, filter, query]);
     const current = pageOf(visible, page);
     const selectedIndex = visible.findIndex((r) => r.row.id === selectedId);
     const selected = selectedIndex >= 0 ? visible[selectedIndex] : null;

     /** Selects a recipient of the filtered list and shows its page. @param index - Position in the filtered list. */
     const selectAt = (index: number) => {
          const next = visible[index];
          if (!next) return;
          setSelectedId(next.row.id);
          setPage(Math.floor(index / PAGE_SIZE));
     };

     if (isLoading) return <div className="p-6"><Loader /></div>;

     return (
          // On desktop the tab fills the window under the top bar and the 44px tab bar; the list and the panel scroll on their own
          <div className="flex min-h-0 flex-1 flex-col lg:h-[calc(100dvh-var(--topbar-h)-44px)] lg:flex-none lg:flex-row lg:overflow-hidden">
               <div className="flex min-w-0 flex-1 flex-col lg:overflow-y-auto">
                    <div className="flex flex-wrap items-center gap-3 px-4 py-3 md:px-6">
                         <SegmentedControl
                              aria-label="Filtr odbiorców"
                              value={filter}
                              onChange={(value) => { setFilter(value); setPage(0); }}
                              options={FILTERS.map((f) => ({
                                   value: f.value,
                                   label: <>{f.label}<span className={f.value === 'missing' && counts.missing > 0 ? 'tabular-nums text-warning' : 'tabular-nums opacity-75'}>{counts[f.value]}</span></>,
                              }))}
                         />
                         <span className="flex-1" />
                         <Input type="search" aria-label="Szukaj firmy" placeholder="Szukaj firmy" leadingIcon={<Search />} wrapperClassName="w-full sm:w-48" value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} />
                         {editable && (
                              <ActionMenu
                                   trigger={<Button leadingIcon={<Plus />} trailingIcon={<ChevronDown />}>Dodaj odbiorców</Button>}
                                   items={[
                                        { label: 'Wklej listę', icon: <ClipboardPaste />, onSelect: () => setDialog('paste') },
                                        { label: 'Dodaj z CRM', icon: <UserPlus />, onSelect: () => setDialog('crm') },
                                   ]}
                              />
                         )}
                    </div>
                    {sequence.kind === 'offer' && <p className="border-t border-border px-4 py-2 text-caption text-fg-muted md:px-6">Kampania ofertowa: dodasz tylko kontakty ze zgodą na informację handlową (art. 398 PKE).</p>}
                    <div className="flex-1 border-t border-border">
                         {rows.length === 0 ? (
                              <EmptyState icon={<UserPlus />} title="Brak odbiorców" description="Dodaj kontakty z CRM albo wklej listę z arkusza." className="py-10" />
                         ) : visible.length === 0 ? (
                              <EmptyState icon={<Search />} title="Nikogo nie znaleziono" description="Zmień filtr albo szukaną frazę." className="py-10" />
                         ) : (
                              <RecipientsTable rows={current.items} field={fields.find((f) => fieldLabel(f.name) !== fieldLabel('company'))} selectedId={selectedId} onSelect={(r) => setSelectedId(r.row.id)} />
                         )}
                    </div>
                    {visible.length > 0 && (
                         <div className="flex items-center gap-3 border-t border-border px-4 py-2.5 text-small text-fg-muted md:px-6">
                              <span className="flex-1 tabular-nums">{current.from}–{current.to} z {current.total}</span>
                              <Button size="sm" variant="ghost" onClick={() => setPage(current.page - 1)} disabled={current.page === 0}>Wstecz</Button>
                              <Button size="sm" onClick={() => setPage(current.page + 1)} disabled={current.page >= current.pages - 1}>Następne</Button>
                         </div>
                    )}
               </div>
               {selected ? (
                    <aside aria-label="Wybrany odbiorca" className="fixed inset-0 z-40 overflow-y-auto bg-bg-surface md:top-0 lg:static lg:z-auto lg:w-[380px] lg:shrink-0 lg:border-l lg:border-border-subtle">
                         <RecipientDetail
                              workspaceId={workspaceId}
                              sequence={sequence}
                              recipient={selected}
                              fields={fields}
                              editable={editable}
                              position={selectedIndex + 1}
                              total={visible.length}
                              onPrev={() => selectAt(selectedIndex - 1)}
                              onNext={() => selectAt(selectedIndex + 1)}
                              onClose={() => setSelectedId(null)}
                         />
                    </aside>
               ) : (
                    rows.length > 0 && (
                         <aside className="hidden border-l border-border-subtle bg-bg-surface px-6 py-5 lg:block lg:w-[380px] lg:shrink-0">
                              <p className="text-small text-fg-subtle">Wybierz firmę z listy, żeby zobaczyć jej pola, zgodę i mail, który dostanie.</p>
                         </aside>
                    )
               )}
               {dialog === 'crm' && <CrmPicker workspaceId={workspaceId} sequence={sequence} onClose={() => setDialog(null)} />}
               {dialog === 'paste' && <PasteImport workspaceId={workspaceId} sequence={sequence} onClose={() => setDialog(null)} />}
          </div>
     );
}
