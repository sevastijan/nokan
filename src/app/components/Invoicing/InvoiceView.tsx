'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button, Input } from '@/components/ui';
import { useGetInvoiceKsefDocumentMutation, useGetInvoicePdfMutation, useRetryInvoiceKsefMutation, useSendInvoiceEmailMutation, useSetInvoicePaidMutation } from '@/app/store/invoicingApi';
import type { InvoiceDetail } from '@/app/types/invoicingTypes';
import { invoiceState } from '@/lib/invoicing/list';
import { downloadBase64, downloadText, errorText, formatDateTime, formatMoney, KIND_LABELS, KSEF_STATUS, PAYMENT_LABELS, VAT_RATE_LABELS } from './shared';

/**
 * @param day - ISO day.
 * @returns For example "8 stycznia 2027".
 */
const fullDate = (day: string) => new Date(`${day.slice(0, 10)}T00:00`).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' });

/**
 * An issued invoice, read-only: header, buyer, lines, totals, KSeF state
 * and the actions that remain (paid, correction, KSeF retry, XML and UPO,
 * PDF and e-mail to the buyer).
 *
 * @param props.invoice - Issued invoice.
 */
export default function InvoiceView({ invoice: inv }: { invoice: InvoiceDetail }) {
     const router = useRouter();
     const [setPaid, { isLoading: paying }] = useSetInvoicePaidMutation();
     const [retry, { isLoading: retrying }] = useRetryInvoiceKsefMutation();
     const [getDocument] = useGetInvoiceKsefDocumentMutation();
     const [getPdf, { isLoading: renderingPdf }] = useGetInvoicePdfMutation();
     const [sendEmail, { isLoading: sending }] = useSendInvoiceEmailMutation();
     const [mailTo, setMailTo] = useState(inv.buyer_email ?? '');
     const ksef = KSEF_STATUS[inv.ksef_status];

     const togglePaid = async () => {
          try {
               await setPaid({ id: inv.id, paid: inv.status !== 'paid' }).unwrap();
               toast.success(inv.status === 'paid' ? 'Oznaczono jako nieopłaconą' : 'Oznaczono jako opłaconą');
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     const retryKsef = async () => {
          try {
               await retry(inv.id).unwrap();
               toast.success('Faktura wróciła do kolejki KSeF');
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     /**
      * @param document - XML as sent, or UPO.
      */
     const download = async (document: 'xml' | 'upo') => {
          try {
               const file = await getDocument({ id: inv.id, document }).unwrap();
               downloadText(file.fileName, file.content);
          } catch (err) {
               toast.error(errorText(err, 'Nie udało się pobrać'));
          }
     };

     const downloadPdf = async () => {
          try {
               const file = await getPdf(inv.id).unwrap();
               downloadBase64(file.fileName, file.base64);
          } catch (err) {
               toast.error(errorText(err, 'Nie udało się utworzyć PDF'));
          }
     };

     const mail = async () => {
          try {
               const after = await sendEmail({ id: inv.id, to: mailTo.trim() || undefined }).unwrap();
               toast.success(`Wysłano do ${after.mailed_to}`);
          } catch (err) {
               toast.error(errorText(err, 'Nie udało się wysłać'));
          }
     };

     const state = invoiceState(inv);
     const amount = (value: string) => formatMoney(value, inv.currency);
     const facts = [
          { label: 'Wystawiona', value: inv.issue_date && fullDate(inv.issue_date) },
          { label: 'Sprzedaż', value: inv.sale_date && inv.sale_date !== inv.issue_date && fullDate(inv.sale_date) },
          { label: 'Termin zapłaty', value: inv.due_date && fullDate(inv.due_date) },
          { label: 'Forma płatności', value: PAYMENT_LABELS[inv.payment_method] },
     ].filter((fact) => fact.value);

     return (
          <div className="@container flex min-h-0 flex-1 flex-col">
               <div className="min-h-0 flex-1 overflow-y-auto">
                    <div className="flex flex-col gap-9 px-5 pt-3 pb-8 md:px-10 md:pt-9 @[760px]:flex-row @[760px]:justify-between">
                         <article className="flex w-full max-w-[640px] min-w-0 flex-col gap-7">
                              <header className="flex flex-wrap items-start justify-between gap-x-5 gap-y-2">
                                   <div className="min-w-0">
                                        <p className={state.late ? 'text-warning' : 'text-fg-muted'}>{state.label}</p>
                                        <h2 className="text-title text-fg">{inv.buyer_name}</h2>
                                        <p className="text-fg-muted">
                                             {KIND_LABELS[inv.kind]} {inv.number}
                                        </p>
                                   </div>
                                   <p className="text-[28px] leading-[34px] font-semibold tracking-[-0.02em] whitespace-nowrap text-fg tabular-nums">{amount(inv.gross_total)}</p>
                              </header>
                              {(inv.corrects || inv.advances.length > 0) && (
                                   <p className="text-fg-muted">
                                        {inv.corrects ? 'Koryguje ' : 'Rozlicza '}
                                        {(inv.corrects ? [inv.corrects] : inv.advances).map((ref, i) => (
                                             <span key={ref.id}>
                                                  {i > 0 && ', '}
                                                  <Link className="text-fg underline underline-offset-[3px]" href={`/invoices/${ref.id}`}>
                                                       {ref.number}
                                                  </Link>
                                             </span>
                                        ))}
                                        {inv.correction_reason && `. ${inv.correction_reason}`}
                                   </p>
                              )}
                              <div>
                                   <table className="w-full border-collapse text-left text-fg tabular-nums">
                                        <thead>
                                             <tr className="border-b-2 border-fg">
                                                  <th className="py-2 pr-3 font-semibold">{inv.kind === 'ZAL' ? 'Zamówienie' : inv.kind === 'KOR' ? 'Pozycje po korekcie' : 'Pozycja'}</th>
                                                  <th className="py-2 pr-3 text-right font-semibold">Ilość</th>
                                                  <th className="py-2 text-right font-semibold">Netto</th>
                                             </tr>
                                        </thead>
                                        <tbody>
                                             {inv.lines.map((l) => (
                                                  <tr key={l.id} className="border-b border-border align-top">
                                                       <td className="py-3 pr-3 break-words">
                                                            {l.name}
                                                            <span className="block text-small text-fg-muted">
                                                                 {amount(l.unit_net)} za {l.unit}, VAT {VAT_RATE_LABELS[l.vat_rate]}
                                                            </span>
                                                       </td>
                                                       <td className="py-3 pr-3 text-right whitespace-nowrap">
                                                            {l.quantity} {l.unit}
                                                       </td>
                                                       <td className="py-3 text-right whitespace-nowrap">{amount(l.net)}</td>
                                                  </tr>
                                             ))}
                                        </tbody>
                                   </table>
                                   {inv.lines.length === 0 && <p className="py-3 text-fg-muted">{inv.kind === 'KOR' ? 'Wszystkie pozycje anulowane' : 'Brak pozycji'}</p>}
                                   <dl className="ml-auto grid w-fit grid-cols-[auto_auto] gap-x-8 gap-y-1.5 pt-3.5 text-right tabular-nums">
                                        <dt className="text-fg-muted">Netto{inv.kind === 'KOR' ? ' (różnica)' : inv.kind === 'ROZ' ? ' (do zapłaty)' : ''}</dt>
                                        <dd className="text-fg">{amount(inv.net_total)}</dd>
                                        <dt className="text-fg-muted">VAT</dt>
                                        <dd className="text-fg">{amount(inv.vat_total)}</dd>
                                        <dt className="font-semibold text-fg">Razem</dt>
                                        <dd className="font-semibold text-fg">{amount(inv.gross_total)}</dd>
                                   </dl>
                              </div>
                              {inv.notes && <p className="text-fg-muted">Uwagi: {inv.notes}</p>}
                         </article>
                         <aside aria-label="Szczegóły" className="flex w-full max-w-[640px] flex-col gap-7 @[760px]:w-[250px] @[760px]:shrink-0">
                              <section className="flex flex-col gap-2.5">
                                   <h3 className="text-heading text-fg">Szczegóły</h3>
                                   <dl className="flex flex-col gap-2.5">
                                        {facts.map((fact) => (
                                             <div key={fact.label}>
                                                  <dt className="text-fg-muted">{fact.label}</dt>
                                                  <dd className="text-fg">{fact.value}</dd>
                                             </div>
                                        ))}
                                        <div>
                                             <dt className="text-fg-muted">Nabywca</dt>
                                             <dd className="break-words text-fg">
                                                  {[inv.buyer_nip && `NIP ${inv.buyer_nip}`, inv.buyer_address_line1, inv.buyer_address_line2, inv.buyer_country !== 'PL' && inv.buyer_country].filter(Boolean).join(', ') || 'Bez adresu'}
                                             </dd>
                                        </div>
                                   </dl>
                              </section>
                              <section className="flex flex-col items-start gap-2">
                                   <h3 className="text-heading text-fg">KSeF</h3>
                                   <p className={ksef.tone === 'danger' ? 'text-danger' : 'text-fg'}>{ksef.label[0].toUpperCase() + ksef.label.slice(1)}</p>
                                   {inv.ksef_number && <p className="font-mono text-small break-all text-fg-muted">{inv.ksef_number}</p>}
                                   {inv.ksef_error && <p className="text-small break-words text-danger">{inv.ksef_error}</p>}
                                   {(inv.ksef_accepted_at || inv.ksef_sent_at) && <p className="text-small text-fg-muted">{inv.ksef_accepted_at ? `Przyjęta ${formatDateTime(inv.ksef_accepted_at)}` : `Wysłana ${formatDateTime(inv.ksef_sent_at!)}`}</p>}
                                   <div className="flex flex-wrap gap-2">
                                        {(inv.ksef_status === 'error' || inv.ksef_status === 'rejected') && (
                                             <Button onClick={retryKsef} disabled={retrying}>
                                                  Wyślij ponownie
                                             </Button>
                                        )}
                                        {inv.ksef_sent_at && (
                                             <Button size="sm" variant="soft" onClick={() => download('xml')}>
                                                  Pobierz XML
                                             </Button>
                                        )}
                                        {inv.has_upo && (
                                             <Button size="sm" variant="soft" onClick={() => download('upo')}>
                                                  Pobierz UPO
                                             </Button>
                                        )}
                                   </div>
                              </section>
                              <section className="flex flex-col gap-2">
                                   <h3 className="text-heading text-fg">E-mail do klienta</h3>
                                   <p className="text-small text-fg-muted">
                                        {inv.mailed_at && inv.mailed_to ? `Wysłana do ${inv.mailed_to}, ${formatDateTime(inv.mailed_at)}` : inv.ksef_number ? 'Jeszcze nie wysłana.' : 'Najlepiej wysłać, gdy faktura dostanie numer KSeF. Wtedy PDF ma kod QR.'}
                                   </p>
                                   {inv.mail_error && <p className="text-small break-words text-danger">{inv.mail_error}</p>}
                                   <Input type="email" placeholder="Adres e-mail" aria-label="Adres e-mail" value={mailTo} onChange={(e) => setMailTo(e.target.value)} />
                                   <Button className="self-start" onClick={mail} disabled={sending || !mailTo.trim()}>
                                        {inv.mailed_at ? 'Wyślij ponownie' : 'Wyślij fakturę'}
                                   </Button>
                              </section>
                         </aside>
                    </div>
               </div>
               <div className="flex flex-wrap items-center gap-2 border-t border-border px-5 pt-3.5 pb-[calc(14px+env(safe-area-inset-bottom))] md:px-10">
                    <Button variant={inv.status === 'paid' ? 'secondary' : 'primary'} className="h-11 px-5 max-md:w-full" onClick={togglePaid} disabled={paying}>
                         {inv.status === 'paid' ? 'Oznacz jako nieopłaconą' : 'Oznacz jako opłaconą'}
                    </Button>
                    <Button className="h-11 px-5 max-md:flex-1" onClick={downloadPdf} disabled={renderingPdf}>
                         Pobierz PDF
                    </Button>
                    {(inv.kind === 'VAT' || inv.kind === 'KOR') && (
                         <Button variant="ghost" className="h-11 max-md:flex-1" onClick={() => router.push(`/invoices/new?kind=KOR&corrects=${inv.id}`)}>
                              Wystaw korektę
                         </Button>
                    )}
               </div>
          </div>
     );
}
