'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FileText } from 'lucide-react';
import { Badge, Button, EmptyState, Input, SegmentedControl, Select } from '@/components/ui';
import Loader from '@/app/components/Loader';
import { useListInvoicesQuery, type InvoiceListFilter } from '@/app/store/invoicingApi';
import type { InvoiceKind } from '@/app/types/invoicingTypes';
import { formatMoney, KIND_LABELS, KSEF_STATUS, STATUS_LABELS } from './shared';

/** Quick views of the list. */
type View = 'all' | 'draft' | 'unpaid' | 'ksef';

const VIEWS: Record<View, { label: string; filter: InvoiceListFilter }> = {
     all: { label: 'Wszystkie', filter: {} },
     draft: { label: 'Szkice', filter: { status: 'draft' } },
     unpaid: { label: 'Nieopłacone', filter: { status: 'issued' } },
     ksef: { label: 'Błędy KSeF', filter: {} },
};

/**
 * Invoice list with quick views, search, and the way to a new invoice.
 */
export default function InvoiceList() {
     const router = useRouter();
     const [view, setView] = useState<View>('all');
     const [q, setQ] = useState('');
     const [newKind, setNewKind] = useState<InvoiceKind>('VAT');
     const { data = [], isLoading } = useListInvoicesQuery({ ...VIEWS[view].filter, q: q.trim() || undefined });
     const rows = view === 'ksef' ? data.filter((i) => i.ksef_status === 'error' || i.ksef_status === 'rejected') : data;

     return (
          <section className="flex flex-col gap-4">
               <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                         <h1 className="text-title font-semibold text-fg">Faktury</h1>
                         <p className="text-small text-fg-muted">Wystawione faktury trafiają same do KSeF.</p>
                    </div>
                    <div className="flex items-center gap-2">
                         <Link href="/invoices/settings" className="text-small text-fg-muted hover:text-fg">
                              Ustawienia
                         </Link>
                         <Select aria-label="Rodzaj nowej faktury" value={newKind} onChange={(e) => setNewKind(e.target.value as InvoiceKind)}>
                              {(['VAT', 'ZAL', 'ROZ'] as InvoiceKind[]).map((k) => (
                                   <option key={k} value={k}>
                                        {KIND_LABELS[k]}
                                   </option>
                              ))}
                         </Select>
                         <Button variant="primary" onClick={() => router.push(`/invoices/new?kind=${newKind}`)}>
                              Nowa faktura
                         </Button>
                    </div>
               </div>

               <div className="flex flex-wrap items-center gap-3">
                    <SegmentedControl aria-label="Widok" value={view} onChange={setView} options={(Object.keys(VIEWS) as View[]).map((v) => ({ value: v, label: VIEWS[v].label }))} />
                    <Input className="max-w-xs" placeholder="Numer, nabywca, NIP, numer KSeF" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Szukaj faktur" />
               </div>

               {isLoading ? (
                    <Loader />
               ) : rows.length === 0 ? (
                    <EmptyState icon={<FileText />} title="Brak faktur" description={view === 'all' && !q ? 'Wystaw pierwszą fakturę przyciskiem „Nowa faktura”.' : 'Nic nie pasuje do filtra.'} />
               ) : (
                    <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
                         {rows.map((inv) => (
                              <li key={inv.id}>
                                   <Link href={`/invoices/${inv.id}`} className="flex flex-wrap items-center gap-3 px-3 py-2 hover:bg-bg-hover">
                                        <div className="flex min-w-0 flex-1 flex-col">
                                             <span className="flex flex-wrap items-center gap-2 font-medium text-fg">
                                                  <span className="font-mono">{inv.number ?? 'Szkic'}</span>
                                                  {inv.kind !== 'VAT' && <Badge>{KIND_LABELS[inv.kind]}</Badge>}
                                                  {inv.status !== 'issued' && <Badge tone={inv.status === 'paid' ? 'accent' : 'neutral'}>{STATUS_LABELS[inv.status]}</Badge>}
                                                  {inv.status !== 'draft' && <Badge tone={KSEF_STATUS[inv.ksef_status].tone}>KSeF: {KSEF_STATUS[inv.ksef_status].label}</Badge>}
                                             </span>
                                             <span className="truncate text-small text-fg-muted">
                                                  {inv.buyer_name}
                                                  {inv.issue_date ? ` · ${inv.issue_date}` : ''}
                                                  {inv.due_date && inv.status === 'issued' ? ` · termin ${inv.due_date}` : ''}
                                             </span>
                                        </div>
                                        <span className="text-body font-medium tabular-nums text-fg">{formatMoney(inv.gross_total, inv.currency)}</span>
                                   </Link>
                              </li>
                         ))}
                    </ul>
               )}
          </section>
     );
}
