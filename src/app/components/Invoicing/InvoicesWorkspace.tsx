'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ListGroup, ListRow, ListSheet, ListTitle, SheetEmpty, SheetLoading } from '@/components/layout';
import { Button, Input } from '@/components/ui';
import { useGetInvoiceQuery, useListInvoicesQuery } from '@/app/store/invoicingApi';
import type { InvoiceKind } from '@/app/types/invoicingTypes';
import { formatRelativeDate } from '@/lib/format-date';
import { amountDue, daysOverdue, groupInvoices, invoiceGroup } from '@/lib/invoicing/list';
import InvoiceForm from './InvoiceForm';
import InvoiceView from './InvoiceView';
import { formatMoney } from './shared';

/** Closed invoices shown before "Pokaż wszystkie". */
const PAID_LIMIT = 10;

/** Props of {@link InvoicesWorkspace}. */
export interface InvoicesWorkspaceProps {
     /** Open invoice. */
     invoiceId?: string;
     /** A new invoice instead of an existing one. */
     creating?: { kind: InvoiceKind; correctsId: string | null };
}

/** "Faktury": invoices by what has to be done with them, and the open one on the sheet. */
export function InvoicesWorkspace({ invoiceId, creating }: InvoicesWorkspaceProps) {
     const router = useRouter();
     const [query, setQuery] = useState('');
     const [showPaid, setShowPaid] = useState(false);
     const { data: invoices = [], isLoading } = useListInvoicesQuery({ q: query.trim() || undefined });
     const { data: every = [] } = useListInvoicesQuery({});
     const groups = useMemo(() => groupInvoices(invoices), [invoices]);
     // On a wide screen the first invoice that needs something is open
     const shownId = invoiceId ?? (creating ? undefined : groups[0]?.invoices[0]?.id);
     const { currentData: invoice, isFetching } = useGetInvoiceQuery(shownId ?? '', { skip: !shownId });
     const due = amountDue(every);

     const sheet = creating ? (
          <InvoiceForm key={creating.correctsId ?? 'new'} kind={creating.kind} correctsId={creating.correctsId} />
     ) : invoice ? (
          invoice.status === 'draft' ? <InvoiceForm key={invoice.id} kind={invoice.kind} draft={invoice} /> : <InvoiceView key={invoice.id} invoice={invoice} />
     ) : isLoading || isFetching ? (
          <SheetLoading />
     ) : (
          <SheetEmpty title={shownId ? 'Nie ma takiej faktury' : 'Nie ma jeszcze faktur'}>{shownId ? 'Mogła zostać usunięta.' : 'Wystaw pierwszą przyciskiem „Nowa faktura”. Do KSeF trafi sama.'}</SheetEmpty>
     );

     return (
          <ListSheet
               sheetKey={invoiceId}
               label="Faktury"
               backLabel="Faktury"
               open={!!invoiceId || !!creating}
               onBack={() => router.push('/invoices')}
               loading={isLoading}
               header={
                    <>
                         <ListTitle
                              aside={
                                   <Button variant="primary" onClick={() => router.push('/invoices/new')}>
                                        Nowa faktura
                                   </Button>
                              }
                         >
                              Faktury
                         </ListTitle>
                         <div className="flex items-baseline justify-between gap-3 text-fg-muted">
                              <span>{due ? <>Do zapłaty <span className="font-semibold whitespace-nowrap text-fg tabular-nums">{due}</span></> : 'Wszystko zapłacone'}</span>
                              <Link href="/invoices/settings" className="underline underline-offset-[3px] hover:text-fg">
                                   Ustawienia
                              </Link>
                         </div>
                         <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Szukaj faktury" placeholder="Numer, firma, NIP" />
                    </>
               }
               sheet={sheet}
          >
               {groups.map((group) => {
                    const short = group.id === 'paid' && !showPaid && group.invoices.length > PAID_LIMIT;
                    return (
                         <ListGroup key={group.id} title={group.title} count={group.invoices.length} warning={group.id === 'overdue' || group.id === 'problem'}>
                              {(short ? group.invoices.slice(0, PAID_LIMIT) : group.invoices).map((i) => {
                                   const late = invoiceGroup(i) === 'overdue';
                                   const date = i.status === 'paid' ? i.paid_at : i.due_date;
                                   return (
                                        <ListRow
                                             key={i.id}
                                             title={i.buyer_name || 'Bez nabywcy'}
                                             subtitle={`${i.number ?? 'Szkic'}, ${formatMoney(i.gross_total, i.currency)}`}
                                             time={i.status === 'draft' || !date ? undefined : late ? `${daysOverdue(i)} dni` : formatRelativeDate(date)}
                                             late={late}
                                             selected={i.id === shownId}
                                             onSelect={() => router.push(`/invoices/${i.id}`)}
                                        />
                                   );
                              })}
                              {short && (
                                   <button type="button" onClick={() => setShowPaid(true)} className="min-h-11 cursor-pointer px-9 text-fg-muted hover:text-fg md:px-8">
                                        Pokaż wszystkie
                                   </button>
                              )}
                         </ListGroup>
                    );
               })}
               {!isLoading && groups.length === 0 && query.trim() && <p className="px-5 pt-4 text-fg-muted md:px-3">Nic nie pasuje do „{query.trim()}”.</p>}
          </ListSheet>
     );
}
