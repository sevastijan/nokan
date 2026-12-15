'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Badge, Button, Input } from '@/components/ui';
import { useGetInvoiceKsefDocumentMutation, useGetInvoicePdfMutation, useRetryInvoiceKsefMutation, useSendInvoiceEmailMutation, useSetInvoicePaidMutation } from '@/app/store/invoicingApi';
import type { InvoiceDetail } from '@/app/types/invoicingTypes';
import { downloadBase64, downloadText, errorText, formatDateTime, formatMoney, KIND_LABELS, KSEF_STATUS, PAYMENT_LABELS, STATUS_LABELS, VAT_RATE_LABELS } from './shared';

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

     return (
          <section className="flex flex-col gap-6">
               <div className="flex flex-col gap-2">
                    <Link href="/invoices" className="text-small text-fg-muted hover:text-fg">
                         ← Faktury
                    </Link>
                    <div className="flex flex-wrap items-center gap-2">
                         <h1 className="font-mono text-title font-semibold text-fg">{inv.number}</h1>
                         <Badge>{KIND_LABELS[inv.kind]}</Badge>
                         <Badge tone={inv.status === 'paid' ? 'accent' : 'neutral'}>{STATUS_LABELS[inv.status]}</Badge>
                    </div>
                    <p className="text-small text-fg-muted">
                         Wystawiona {inv.issue_date}
                         {inv.sale_date ? ` · sprzedaż ${inv.sale_date}` : ''}
                         {inv.due_date ? ` · termin ${inv.due_date}` : ''} · {PAYMENT_LABELS[inv.payment_method]}
                         {inv.paid_at ? ` · zapłacono ${inv.paid_at.slice(0, 10)}` : ''}
                    </p>
                    {inv.corrects && (
                         <p className="text-small text-fg-muted">
                              Koryguje{' '}
                              <Link className="font-mono underline" href={`/invoices/${inv.corrects.id}`}>
                                   {inv.corrects.number}
                              </Link>
                              {inv.correction_reason ? `: ${inv.correction_reason}` : ''}
                         </p>
                    )}
                    {inv.advances.length > 0 && (
                         <p className="text-small text-fg-muted">
                              Rozlicza:{' '}
                              {inv.advances.map((a, i) => (
                                   <span key={a.id}>
                                        {i > 0 && ', '}
                                        <Link className="font-mono underline" href={`/invoices/${a.id}`}>
                                             {a.number}
                                        </Link>
                                   </span>
                              ))}
                         </p>
                    )}
               </div>

               <div className="flex flex-col gap-2 rounded-md border border-border p-3">
                    <div className="flex flex-wrap items-center gap-2">
                         <span className="text-small font-medium text-fg">KSeF</span>
                         <Badge tone={ksef.tone}>{ksef.label}</Badge>
                         {inv.ksef_number && <span className="font-mono text-small text-fg">{inv.ksef_number}</span>}
                    </div>
                    {inv.ksef_error && <p className="text-small text-danger">{inv.ksef_error}</p>}
                    <p className="text-caption text-fg-subtle">
                         {inv.ksef_sent_at ? `Wysłana ${formatDateTime(inv.ksef_sent_at)}` : 'Jeszcze nie wysłana'}
                         {inv.ksef_accepted_at ? ` · przyjęta ${formatDateTime(inv.ksef_accepted_at)}` : ''}
                    </p>
                    <div className="flex flex-wrap gap-2">
                         {(inv.ksef_status === 'error' || inv.ksef_status === 'rejected') && (
                              <Button size="sm" onClick={retryKsef} disabled={retrying}>
                                   Wyślij ponownie
                              </Button>
                         )}
                         {inv.ksef_sent_at && (
                              <Button size="sm" variant="ghost" onClick={() => download('xml')}>
                                   Pobierz XML
                              </Button>
                         )}
                         {inv.has_upo && (
                              <Button size="sm" variant="ghost" onClick={() => download('upo')}>
                                   Pobierz UPO
                              </Button>
                         )}
                    </div>
               </div>

               <div className="flex flex-col gap-2 rounded-md border border-border p-3">
                    <div className="flex flex-wrap items-center gap-2">
                         <span className="text-small font-medium text-fg">PDF i e-mail</span>
                         {inv.mailed_at && <Badge tone="accent">wysłana mailem</Badge>}
                    </div>
                    {inv.mail_error && <p className="text-small text-danger">{inv.mail_error}</p>}
                    <p className="text-caption text-fg-subtle">
                         {inv.mailed_at && inv.mailed_to
                              ? `Wysłana do ${inv.mailed_to} ${formatDateTime(inv.mailed_at)}`
                              : inv.ksef_number
                                ? 'Jeszcze nie wysłana do nabywcy'
                                : 'PDF ma kod QR KSeF po przesłaniu faktury; mail idzie sam po nadaniu numeru KSeF, jeśli jest włączony'}
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                         <Button size="sm" variant="secondary" onClick={downloadPdf} disabled={renderingPdf}>
                              Pobierz PDF
                         </Button>
                         <Input wrapperClassName="w-64" size="sm" type="email" placeholder="adres e-mail" aria-label="Adres e-mail" value={mailTo} onChange={(e) => setMailTo(e.target.value)} />
                         <Button size="sm" variant="ghost" onClick={mail} disabled={sending || !mailTo.trim()}>
                              {inv.mailed_at ? 'Wyślij ponownie' : 'Wyślij mailem'}
                         </Button>
                    </div>
               </div>

               <div className="flex flex-col gap-1">
                    <h2 className="text-heading font-semibold text-fg">Nabywca</h2>
                    <p className="text-body text-fg">{inv.buyer_name}</p>
                    <p className="text-small text-fg-muted">
                         {[inv.buyer_nip && `NIP ${inv.buyer_nip}`, inv.buyer_address_line1, inv.buyer_address_line2, inv.buyer_country !== 'PL' && inv.buyer_country, inv.buyer_email].filter(Boolean).join(' · ')}
                    </p>
               </div>

               <div className="flex flex-col gap-2">
                    <h2 className="text-heading font-semibold text-fg">{inv.kind === 'ZAL' ? 'Zamówienie' : inv.kind === 'KOR' ? 'Pozycje po korekcie' : 'Pozycje'}</h2>
                    <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
                         {inv.lines.map((l) => (
                              <li key={l.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                                   <span className="min-w-0 flex-1 text-body text-fg">{l.name}</span>
                                   <span className="text-small tabular-nums text-fg-muted">
                                        {l.quantity} {l.unit} × {formatMoney(l.unit_net, inv.currency)} · VAT {VAT_RATE_LABELS[l.vat_rate]}
                                   </span>
                                   <span className="w-32 text-right text-body tabular-nums text-fg">{formatMoney(l.gross, inv.currency)}</span>
                              </li>
                         ))}
                         {inv.lines.length === 0 && <li className="px-3 py-2 text-small text-fg-muted">Wszystkie pozycje anulowane</li>}
                    </ul>
                    <dl className="ml-auto grid grid-cols-2 gap-x-6 gap-y-1 text-small tabular-nums">
                         <dt className="text-fg-muted">Netto{inv.kind === 'KOR' ? ' (różnica)' : inv.kind === 'ROZ' ? ' (do zapłaty)' : ''}</dt>
                         <dd className="text-right text-fg">{formatMoney(inv.net_total, inv.currency)}</dd>
                         <dt className="text-fg-muted">VAT</dt>
                         <dd className="text-right text-fg">{formatMoney(inv.vat_total, inv.currency)}</dd>
                         <dt className="font-medium text-fg">Brutto</dt>
                         <dd className="text-right font-medium text-fg">{formatMoney(inv.gross_total, inv.currency)}</dd>
                    </dl>
                    {inv.notes && <p className="text-small text-fg-muted">Uwagi: {inv.notes}</p>}
               </div>

               <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
                    {(inv.kind === 'VAT' || inv.kind === 'KOR') && <Button onClick={() => router.push(`/invoices/new?kind=KOR&corrects=${inv.id}`)}>Wystaw korektę</Button>}
                    <Button variant={inv.status === 'paid' ? 'secondary' : 'primary'} onClick={togglePaid} disabled={paying}>
                         {inv.status === 'paid' ? 'Oznacz jako nieopłaconą' : 'Oznacz jako opłaconą'}
                    </Button>
               </div>
          </section>
     );
}
