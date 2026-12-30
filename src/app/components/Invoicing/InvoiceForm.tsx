'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Trash2 } from 'lucide-react';
import { Button, Field, IconButton, Input, SegmentedControl, Select, Textarea } from '@/components/ui';
import Loader from '@/app/components/Loader';
import { useGetCrmCompaniesQuery } from '@/app/store/apiSlice';
import { useCreateInvoiceDraftMutation, useDeleteInvoiceDraftMutation, useGetInvoiceQuery, useIssueInvoiceMutation, useListInvoicesQuery, useUpdateInvoiceDraftMutation } from '@/app/store/invoicingApi';
import type { InvoiceDetail, InvoiceDraftInput, InvoiceKind, InvoiceLineInput, InvoicePaymentMethod, InvoiceVatRate } from '@/app/types/invoicingTypes';
import { errorText, formatMoney, KIND_LABELS, PAYMENT_LABELS, VAT_RATE_LABELS } from './shared';

/** Form heading per invoice kind, e.g. "Nowa faktura VAT" or "Szkic: korekta". */
const FORM_TITLES: Record<InvoiceKind, { create: string; draft: string }> = {
     VAT: { create: 'Nowa faktura VAT', draft: 'Szkic: faktura VAT' },
     ZAL: { create: 'Nowa faktura zaliczkowa', draft: 'Szkic: faktura zaliczkowa' },
     ROZ: { create: 'Nowa faktura rozliczeniowa', draft: 'Szkic: faktura rozliczeniowa' },
     KOR: { create: 'Nowa korekta', draft: 'Szkic: korekta' },
};

/**
 * Returns the heading of the invoice form.
 * @param kind - invoice kind being edited
 * @param isDraft - true when editing a saved draft
 * @returns Polish heading text
 */
function formTitle(kind: InvoiceKind, isDraft: boolean): string {
     return isDraft ? FORM_TITLES[kind].draft : FORM_TITLES[kind].create;
}

/** Percentage of each rate, for the preview of line values. */
const RATE_PERCENT: Record<InvoiceVatRate, number> = { '23': 23, '8': 8, '5': 5, '0 KR': 0, '0 WDT': 0, '0 EX': 0, zw: 0, 'np I': 0, 'np II': 0, oo: 0 };

const EMPTY_LINE: InvoiceLineInput = { name: '', quantity: '1', unit: 'szt.', unit_net: '', vat_rate: '23' };

/**
 * @param line - Line as typed.
 * @returns Net and gross preview (the server computes the stored values).
 */
function preview(line: InvoiceLineInput): { net: number; gross: number } {
     const net = Math.round(Number(line.quantity.replace(',', '.')) * Number(line.unit_net.replace(',', '.')) * 100) / 100 || 0;
     return { net, gross: Math.round(net * (100 + RATE_PERCENT[line.vat_rate])) / 100 };
}

/**
 * @param d - Detail of an invoice.
 * @returns Its content as draft input.
 */
function inputFrom(d: InvoiceDetail): InvoiceDraftInput {
     return {
          kind: d.kind,
          series_id: d.series_id,
          issue_date: d.issue_date,
          sale_date: d.sale_date,
          due_date: d.due_date,
          payment_method: d.payment_method,
          currency: d.currency,
          exchange_rate: d.exchange_rate,
          crm_company_id: d.crm_company_id,
          deal_id: d.deal_id,
          buyer_name: d.buyer_name,
          buyer_nip: d.buyer_nip,
          buyer_address_line1: d.buyer_address_line1,
          buyer_address_line2: d.buyer_address_line2,
          buyer_country: d.buyer_country,
          buyer_email: d.buyer_email,
          buyer_is_company: d.buyer_is_company,
          notes: d.notes,
          corrects_id: d.corrects?.id ?? null,
          correction_reason: d.correction_reason,
          advance_gross: d.kind === 'ZAL' ? d.gross_total : null,
          advance_ids: d.advances.map((a) => a.id),
          lines: d.lines.map(({ name, quantity, unit, unit_net, vat_rate, pkwiu, gtu }) => ({ name, quantity, unit, unit_net, vat_rate, pkwiu, gtu })),
     };
}

/** Props of {@link InvoiceForm}. */
interface InvoiceFormProps {
     kind: InvoiceKind;
     /** Existing draft to edit. */
     draft?: InvoiceDetail;
     /** KOR: the issued invoice to correct (new drafts only). */
     correctsId?: string | null;
}

/**
 * Draft form for all kinds: buyer (typed or from the CRM), lines, payment,
 * and per kind the advance amount (ZAL), the advances settled (ROZ) or the
 * corrected invoice (KOR, lines start as the corrected invoice's lines).
 * "Zapisz szkic" keeps it editable; "Wystaw" numbers it and queues it for KSeF.
 */
export default function InvoiceForm({ kind, draft, correctsId }: InvoiceFormProps) {
     const router = useRouter();
     const { data: companies = [] } = useGetCrmCompaniesQuery();
     const { data: corrected, isLoading: loadingCorrected } = useGetInvoiceQuery(correctsId ?? '', { skip: !correctsId });
     const { data: advancesList = [] } = useListInvoicesQuery({ kind: 'ZAL' }, { skip: kind !== 'ROZ' });
     const [createDraft, { isLoading: creating }] = useCreateInvoiceDraftMutation();
     const [updateDraft, { isLoading: updating }] = useUpdateInvoiceDraftMutation();
     const [issue, { isLoading: issuing }] = useIssueInvoiceMutation();
     const [remove] = useDeleteInvoiceDraftMutation();
     const [form, setForm] = useState<InvoiceDraftInput>(() => (draft ? inputFrom(draft) : { kind, payment_method: 'transfer', currency: 'PLN', buyer_country: 'PL', buyer_is_company: true, lines: [{ ...EMPTY_LINE }], advance_ids: [] }));

     // A new correction starts from the corrected invoice: same buyer, its lines to edit.
     useEffect(() => {
          if (!corrected || draft) return;
          setForm((f) => ({ ...inputFrom(corrected), kind: 'KOR', series_id: null, issue_date: null, sale_date: null, due_date: null, corrects_id: corrected.id, correction_reason: f.correction_reason ?? '', advance_ids: [], notes: null }));
     }, [corrected, draft]);

     const total = useMemo(() => form.lines.reduce((s, l) => s + preview(l).gross, 0), [form.lines]);
     const advances = advancesList.filter((a) => a.status !== 'draft' && a.status !== 'cancelled');
     const busy = creating || updating || issuing;

     /**
      * @param patch - Fields to change.
      */
     const set = (patch: Partial<InvoiceDraftInput>) => setForm((f) => ({ ...f, ...patch }));

     /**
      * @param i - Line index.
      * @param patch - Line fields to change.
      */
     const setLine = (i: number, patch: Partial<InvoiceLineInput>) => setForm((f) => ({ ...f, lines: f.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) }));

     /**
      * Picks a CRM company: the buyer fields follow it (the server fills what stays empty).
      *
      * @param id - Company id, or "" for typing by hand.
      */
     const pickCompany = (id: string) => {
          const c = companies.find((x) => x.id === id);
          if (!c) return set({ crm_company_id: null });
          const [line1, ...rest] = (c.billing_address || c.address || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
          set({ crm_company_id: c.id, buyer_name: c.name, buyer_nip: c.nip ?? '', buyer_address_line1: line1 ?? '', buyer_address_line2: rest.join(', '), buyer_country: c.billing_country || 'PL', buyer_email: c.email ?? '' });
     };

     /**
      * Saves the draft, then optionally issues it.
      *
      * @param andIssue - Whether to issue after saving.
      */
     const save = async (andIssue: boolean) => {
          try {
               const saved = draft ? await updateDraft({ id: draft.id, data: form }).unwrap() : await createDraft(form).unwrap();
               if (andIssue) {
                    const issued = await issue(saved.id).unwrap();
                    toast.success(`Wystawiono ${issued.number}`);
               } else {
                    toast.success('Zapisano szkic');
               }
               if (!draft || andIssue) router.replace(`/invoices/${saved.id}`);
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     /** Switches the kind of a new invoice and keeps what is already typed. */
     const changeKind = (next: InvoiceKind) => {
          set({ kind: next });
          router.replace(`/invoices/new?kind=${next}`);
     };

     const destroy = async () => {
          if (!draft) return router.push('/invoices');
          try {
               await remove(draft.id).unwrap();
               toast.success('Szkic usunięty');
               router.replace('/invoices');
          } catch (err) {
               toast.error(errorText(err, 'Nie udało się usunąć'));
          }
     };

     if (correctsId && loadingCorrected) return <Loader />;

     return (
          <section aria-label={formTitle(form.kind, Boolean(draft))} className="flex min-h-0 flex-1 flex-col">
               <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-3 pb-8 md:px-10 md:pt-9">
               <div className="flex max-w-[760px] flex-col gap-8">
               <div className="flex flex-col gap-3">
                    <h2 className="text-title text-fg">{formTitle(form.kind, Boolean(draft))}</h2>
                    {!draft && form.kind !== 'KOR' && (
                         <SegmentedControl<InvoiceKind>
                              aria-label="Rodzaj faktury"
                              value={form.kind}
                              onChange={changeKind}
                              options={(['VAT', 'ZAL', 'ROZ'] as const).map((k) => ({ value: k, label: KIND_LABELS[k] }))}
                         />
                    )}
                    {form.kind === 'KOR' && corrected && (
                         <p className="text-small text-fg-muted">
                              Korekta faktury <span className="font-mono">{corrected.number}</span>. Pozycje pokazują stan po korekcie; zmień te, które się zmieniają.
                         </p>
                    )}
                    {form.kind === 'KOR' && draft?.corrects && (
                         <p className="text-small text-fg-muted">
                              Korekta faktury <span className="font-mono">{draft.corrects.number}</span>.
                         </p>
                    )}
               </div>

               {form.kind === 'KOR' && (
                    <Field label="Przyczyna korekty" htmlFor="inv-reason">
                         <Input id="inv-reason" value={form.correction_reason ?? ''} onChange={(e) => set({ correction_reason: e.target.value })} />
                    </Field>
               )}

               <div className="flex flex-col gap-4">
                    <h2 className="text-heading text-fg">Nabywca</h2>
                    {form.kind !== 'KOR' && (
                         <Field label="Firma z CRM" htmlFor="inv-company" help="Albo wpisz dane ręcznie poniżej.">
                              <Select id="inv-company" value={form.crm_company_id ?? ''} onChange={(e) => pickCompany(e.target.value)}>
                                   <option value="">wpisz ręcznie</option>
                                   {companies.map((c) => (
                                        <option key={c.id} value={c.id}>
                                             {c.name}
                                             {c.nip ? ` (NIP ${c.nip})` : ''}
                                        </option>
                                   ))}
                              </Select>
                         </Field>
                    )}
                    <div className="grid gap-4 sm:grid-cols-2">
                         <Field label="Nazwa" htmlFor="inv-buyer">
                              <Input id="inv-buyer" value={form.buyer_name ?? ''} onChange={(e) => set({ buyer_name: e.target.value })} />
                         </Field>
                         <Field label="NIP / numer VAT" htmlFor="inv-nip">
                              <Input id="inv-nip" value={form.buyer_nip ?? ''} onChange={(e) => set({ buyer_nip: e.target.value })} disabled={!form.buyer_is_company} />
                         </Field>
                         <Field label="Ulica i numer" htmlFor="inv-addr1">
                              <Input id="inv-addr1" value={form.buyer_address_line1 ?? ''} onChange={(e) => set({ buyer_address_line1: e.target.value })} />
                         </Field>
                         <Field label="Kod i miasto" htmlFor="inv-addr2">
                              <Input id="inv-addr2" value={form.buyer_address_line2 ?? ''} onChange={(e) => set({ buyer_address_line2: e.target.value })} />
                         </Field>
                         <Field label="Kraj (kod)" htmlFor="inv-country">
                              <Input id="inv-country" maxLength={2} value={form.buyer_country ?? 'PL'} onChange={(e) => set({ buyer_country: e.target.value.toUpperCase() })} />
                         </Field>
                         <Field label="E-mail do faktur" htmlFor="inv-email">
                              <Input id="inv-email" type="email" value={form.buyer_email ?? ''} onChange={(e) => set({ buyer_email: e.target.value })} />
                         </Field>
                    </div>
                    <label className="flex min-h-9 items-center gap-2 text-fg max-md:min-h-11">
                         <input type="checkbox" checked={!(form.buyer_is_company ?? true)} onChange={(e) => set({ buyer_is_company: !e.target.checked })} />
                         Osoba prywatna (bez NIP)
                    </label>
               </div>

               <div className="flex flex-col gap-3">
                    <h2 className="text-heading text-fg">{form.kind === 'ZAL' ? 'Zamówienie' : 'Pozycje'}</h2>
                    {form.lines.map((line, i) => (
                         <div key={i} className="grid grid-cols-2 items-end gap-3 rounded-xl bg-bg-hover p-4 sm:grid-cols-[minmax(0,3fr)_5rem_5rem_7rem_9rem_auto]">
                              <Field label="Nazwa" htmlFor={`l-name-${i}`} className="col-span-2 sm:col-span-1">
                                   <Input id={`l-name-${i}`} value={line.name} onChange={(e) => setLine(i, { name: e.target.value })} />
                              </Field>
                              <Field label="Ilość" htmlFor={`l-qty-${i}`}>
                                   <Input id={`l-qty-${i}`} inputMode="decimal" value={line.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} />
                              </Field>
                              <Field label="J.m." htmlFor={`l-unit-${i}`}>
                                   <Input id={`l-unit-${i}`} value={line.unit} onChange={(e) => setLine(i, { unit: e.target.value })} />
                              </Field>
                              <Field label="Cena netto" htmlFor={`l-price-${i}`}>
                                   <Input id={`l-price-${i}`} inputMode="decimal" value={line.unit_net} onChange={(e) => setLine(i, { unit_net: e.target.value })} />
                              </Field>
                              <Field label="VAT" htmlFor={`l-vat-${i}`}>
                                   <Select id={`l-vat-${i}`} value={line.vat_rate} onChange={(e) => setLine(i, { vat_rate: e.target.value as InvoiceVatRate })}>
                                        {(Object.keys(VAT_RATE_LABELS) as InvoiceVatRate[]).map((r) => (
                                             <option key={r} value={r}>
                                                  {VAT_RATE_LABELS[r]}
                                             </option>
                                        ))}
                                   </Select>
                              </Field>
                              <IconButton aria-label="Usuń pozycję" onClick={() => setForm((f) => ({ ...f, lines: f.lines.filter((_, j) => j !== i) }))} disabled={form.lines.length === 1 && form.kind !== 'KOR'} icon={<Trash2 />} />
                              <span className="col-span-2 text-right text-caption tabular-nums text-fg-muted sm:col-span-6">
                                   netto {formatMoney(preview(line).net.toFixed(2), form.currency)}, brutto {formatMoney(preview(line).gross.toFixed(2), form.currency)}
                              </span>
                         </div>
                    ))}
                    <div className="flex items-center justify-between">
                         <Button size="sm" onClick={() => set({ lines: [...form.lines, { ...EMPTY_LINE }] })}>
                              Dodaj pozycję
                         </Button>
                    </div>
               </div>

               {form.kind === 'ZAL' && (
                    <Field label="Otrzymana zaliczka (brutto)" htmlFor="inv-advance" help="VAT liczony od kwoty brutto, w proporcji do stawek zamówienia.">
                         <Input id="inv-advance" inputMode="decimal" value={form.advance_gross ?? ''} onChange={(e) => set({ advance_gross: e.target.value })} />
                    </Field>
               )}

               {form.kind === 'ROZ' && (
                    <div className="flex flex-col gap-2">
                         <h2 className="text-heading text-fg">Rozliczane zaliczki</h2>
                         {advances.length === 0 && <p className="text-small text-fg-muted">Brak wystawionych faktur zaliczkowych.</p>}
                         {advances.map((a) => (
                              <label key={a.id} className="flex min-h-9 items-center gap-2 text-fg max-md:min-h-11">
                                   <input
                                        type="checkbox"
                                        checked={form.advance_ids?.includes(a.id) ?? false}
                                        onChange={(e) => set({ advance_ids: e.target.checked ? [...(form.advance_ids ?? []), a.id] : (form.advance_ids ?? []).filter((x) => x !== a.id) })}
                                   />
                                   <span className="font-mono">{a.number}</span>, {a.buyer_name}, {formatMoney(a.gross_total, a.currency)}
                              </label>
                         ))}
                    </div>
               )}

               <div className="flex flex-col gap-4">
                    <h2 className="text-heading text-fg">Daty i płatność</h2>
                    <div className="grid gap-4 sm:grid-cols-3">
                         <Field label="Data wystawienia" htmlFor="inv-issue" help="Puste: dzień wystawienia.">
                              <Input id="inv-issue" type="date" value={form.issue_date ?? ''} onChange={(e) => set({ issue_date: e.target.value || null })} />
                         </Field>
                         <Field label={form.kind === 'ZAL' ? 'Data otrzymania zaliczki' : 'Data sprzedaży'} htmlFor="inv-sale" help="Puste: taka jak wystawienia.">
                              <Input id="inv-sale" type="date" value={form.sale_date ?? ''} onChange={(e) => set({ sale_date: e.target.value || null })} />
                         </Field>
                         <Field label="Termin płatności" htmlFor="inv-due" help="Puste: z ustawień sprzedawcy.">
                              <Input id="inv-due" type="date" value={form.due_date ?? ''} onChange={(e) => set({ due_date: e.target.value || null })} />
                         </Field>
                         <Field label="Forma płatności" htmlFor="inv-method">
                              <Select id="inv-method" value={form.payment_method ?? 'transfer'} onChange={(e) => set({ payment_method: e.target.value as InvoicePaymentMethod })}>
                                   {(Object.keys(PAYMENT_LABELS) as InvoicePaymentMethod[]).map((m) => (
                                        <option key={m} value={m}>
                                             {PAYMENT_LABELS[m]}
                                        </option>
                                   ))}
                              </Select>
                         </Field>
                         <Field label="Waluta" htmlFor="inv-currency">
                              <Input id="inv-currency" maxLength={3} value={form.currency ?? 'PLN'} onChange={(e) => set({ currency: e.target.value.toUpperCase() })} />
                         </Field>
                         {form.currency && form.currency !== 'PLN' && (
                              <Field label="Kurs NBP" htmlFor="inv-rate" help="Średni kurs z dnia roboczego przed datą sprzedaży.">
                                   <Input id="inv-rate" inputMode="decimal" value={form.exchange_rate ?? ''} onChange={(e) => set({ exchange_rate: e.target.value })} />
                              </Field>
                         )}
                    </div>
                    <Field label="Uwagi na fakturze" htmlFor="inv-notes">
                         <Textarea id="inv-notes" value={form.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} />
                    </Field>
               </div>

               </div>
               </div>
               <div className="flex flex-wrap items-center gap-2 border-t border-border px-5 pt-3.5 pb-[calc(14px+env(safe-area-inset-bottom))] md:px-10">
                    <Button variant="primary" className="h-11 px-5 max-md:w-full" onClick={() => save(true)} disabled={busy}>
                         Wystaw i wyślij do KSeF
                    </Button>
                    <Button className="h-11 px-5 max-md:flex-1" onClick={() => save(false)} disabled={busy}>
                         Zapisz szkic
                    </Button>
                    <Button variant="ghost" className="h-11 max-md:flex-1" onClick={destroy} disabled={busy}>
                         {draft ? 'Usuń szkic' : 'Anuluj'}
                    </Button>
                    <span className="ml-auto text-[18px] font-semibold text-fg tabular-nums max-md:order-first max-md:ml-0 max-md:w-full">{formatMoney(total.toFixed(2), form.currency)}</span>
               </div>
          </section>
     );
}
