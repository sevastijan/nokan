'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Badge, Button, Dialog, Field, Input, Select } from '@/components/ui';
import { useCreateInvoiceSeriesMutation, useDeleteInvoiceSeriesMutation, useGetInvoiceSeriesQuery, useUpdateInvoiceSeriesMutation } from '@/app/store/invoicingApi';
import type { InvoiceKind, InvoiceResetPeriod, InvoiceSeries, InvoiceSeriesInput } from '@/app/types/invoicingTypes';
import { errorText, KIND_LABELS, RESET_LABELS } from './shared';

/** Starting values of a new series. */
const NEW_SERIES: InvoiceSeriesInput = { name: '', kind: 'VAT', pattern: 'FV/{n}/{MM}/{YYYY}', reset_period: 'month', is_default: true };

/**
 * Numbering series: list, add, edit and delete. Kind, pattern and reset lock
 * once a series has invoices.
 */
export default function SeriesPanel() {
     const { data: series = [], isLoading } = useGetInvoiceSeriesQuery();
     const [create, { isLoading: creating }] = useCreateInvoiceSeriesMutation();
     const [update, { isLoading: updating }] = useUpdateInvoiceSeriesMutation();
     const [remove] = useDeleteInvoiceSeriesMutation();
     const [editing, setEditing] = useState<InvoiceSeries | null>(null);
     const [open, setOpen] = useState(false);
     const [form, setForm] = useState<InvoiceSeriesInput>(NEW_SERIES);

     /**
      * Opens the dialog for a new or an existing series.
      *
      * @param s - Series to edit, or null for a new one.
      */
     const openDialog = (s: InvoiceSeries | null) => {
          setEditing(s);
          setForm(s ? { name: s.name, kind: s.kind, pattern: s.pattern, reset_period: s.reset_period, is_default: s.is_default } : NEW_SERIES);
          setOpen(true);
     };

     const submit = async () => {
          try {
               if (editing) await update({ id: editing.id, data: form }).unwrap();
               else await create(form).unwrap();
               setOpen(false);
               toast.success('Zapisano serię');
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     /**
      * @param s - Series to delete.
      */
     const destroy = async (s: InvoiceSeries) => {
          try {
               await remove(s.id).unwrap();
               toast.success('Seria usunięta');
          } catch (err) {
               toast.error(errorText(err, 'Nie udało się usunąć'));
          }
     };

     const locked = !!editing && editing.invoice_count > 0;

     return (
          <section className="flex flex-col gap-4">
               <div className="flex items-end justify-between gap-3">
                    <div>
                         <h2 className="text-heading font-semibold text-fg">Serie numeracji</h2>
                         <p className="text-small text-fg-muted">Znaczniki: {'{n}'} numer, {'{MM}'} miesiąc, {'{YYYY}'} rok. Numeracja jest ciągła, bez dziur.</p>
                    </div>
                    <Button onClick={() => openDialog(null)}>Dodaj serię</Button>
               </div>

               {!isLoading && series.length === 0 && <p className="text-small text-fg-muted">Brak serii. Dodaj co najmniej jedną serię dla faktur VAT.</p>}
               <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
                    {series.map((s) => (
                         <li key={s.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                              <div className="flex min-w-0 flex-1 flex-col">
                                   <span className="flex items-center gap-2 font-medium text-fg">
                                        {s.name}
                                        {s.is_default && <Badge tone="accent">domyślna</Badge>}
                                   </span>
                                   <span className="text-small text-fg-muted">
                                        {KIND_LABELS[s.kind]} · {s.pattern} · reset {RESET_LABELS[s.reset_period]} · następny: {s.next_preview}
                                   </span>
                              </div>
                              <Button size="sm" onClick={() => openDialog(s)}>
                                   Edytuj
                              </Button>
                              {s.invoice_count === 0 && (
                                   <Button size="sm" variant="danger" onClick={() => destroy(s)}>
                                        Usuń
                                   </Button>
                              )}
                         </li>
                    ))}
               </ul>

               <Dialog
                    open={open}
                    onClose={() => setOpen(false)}
                    title={editing ? `Seria ${editing.name}` : 'Nowa seria'}
                    description={locked ? 'Seria ma już faktury, więc rodzaj, wzorzec i reset są zablokowane.' : undefined}
                    footer={
                         <>
                              <Button onClick={() => setOpen(false)}>Anuluj</Button>
                              <Button variant="primary" onClick={submit} disabled={creating || updating || !form.name.trim() || !form.pattern.includes('{n}')}>
                                   Zapisz
                              </Button>
                         </>
                    }
               >
                    <div className="flex flex-col gap-4">
                         <Field label="Nazwa" htmlFor="ser-name">
                              <Input id="ser-name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
                         </Field>
                         <Field label="Rodzaj" htmlFor="ser-kind">
                              <Select id="ser-kind" value={form.kind} disabled={locked} onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value as InvoiceKind }))}>
                                   {(Object.keys(KIND_LABELS) as InvoiceKind[]).map((k) => (
                                        <option key={k} value={k}>
                                             {KIND_LABELS[k]}
                                        </option>
                                   ))}
                              </Select>
                         </Field>
                         <Field label="Wzorzec numeru" htmlFor="ser-pattern">
                              <Input id="ser-pattern" value={form.pattern} disabled={locked} onChange={(e) => setForm((f) => ({ ...f, pattern: e.target.value }))} />
                         </Field>
                         <Field label="Numeracja od 1" htmlFor="ser-reset">
                              <Select id="ser-reset" value={form.reset_period} disabled={locked} onChange={(e) => setForm((f) => ({ ...f, reset_period: e.target.value as InvoiceResetPeriod }))}>
                                   {(Object.keys(RESET_LABELS) as InvoiceResetPeriod[]).map((r) => (
                                        <option key={r} value={r}>
                                             {RESET_LABELS[r]}
                                        </option>
                                   ))}
                              </Select>
                         </Field>
                         <label className="flex items-center gap-2 text-small text-fg">
                              <input type="checkbox" checked={form.is_default} onChange={(e) => setForm((f) => ({ ...f, is_default: e.target.checked }))} />
                              Domyślna dla tego rodzaju faktur
                         </label>
                    </div>
               </Dialog>
          </section>
     );
}
