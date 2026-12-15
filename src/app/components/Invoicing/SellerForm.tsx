'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button, Field, Input, Select } from '@/components/ui';
import { useSaveInvoiceSellerMutation } from '@/app/store/invoicingApi';
import type { InvoiceSeller, InvoiceSellerInput, KsefEnv } from '@/app/types/invoicingTypes';
import { isValidNip } from '@/lib/nip';
import { errorText, KSEF_ENV_LABELS } from './shared';

/** Empty form for the first save. */
const EMPTY: InvoiceSellerInput = {
     name: '',
     nip: '',
     address_line1: '',
     address_line2: null,
     country_code: 'PL',
     email: null,
     phone: null,
     bank_account: null,
     bank_name: null,
     default_payment_days: 14,
     ksef_env: 'test',
};

/**
 * Seller data printed on every invoice and sent to KSeF.
 *
 * @param props.seller - Saved data, or null before the first save.
 */
export default function SellerForm({ seller }: { seller: InvoiceSeller | null }) {
     const [save, { isLoading }] = useSaveInvoiceSellerMutation();
     const [form, setForm] = useState<InvoiceSellerInput>(EMPTY);

     useEffect(() => {
          if (seller) {
               const { name, nip, address_line1, address_line2, country_code, email, phone, bank_account, bank_name, default_payment_days, ksef_env } = seller;
               setForm({ name, nip, address_line1, address_line2, country_code, email, phone, bank_account, bank_name, default_payment_days, ksef_env });
          }
     }, [seller]);

     /**
      * @param key - Field.
      * @returns Change handler that stores the trimmed-to-null value.
      */
     const bind = (key: keyof InvoiceSellerInput) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

     const nipInvalid = !!form.nip && !isValidNip(form.nip);
     const envChange = !!seller && seller.ksef_token_set && seller.ksef_env !== form.ksef_env;

     const submit = async () => {
          try {
               await save({ ...form, default_payment_days: Number(form.default_payment_days) }).unwrap();
               toast.success('Zapisano dane sprzedawcy');
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     return (
          <section className="flex flex-col gap-4">
               <div>
                    <h2 className="text-heading font-semibold text-fg">Sprzedawca</h2>
                    <p className="text-small text-fg-muted">Dane z każdej faktury i z pliku wysyłanego do KSeF.</p>
               </div>
               <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Nazwa firmy" htmlFor="inv-name" className="sm:col-span-2">
                         <Input id="inv-name" value={form.name} onChange={bind('name')} />
                    </Field>
                    <Field label="NIP" htmlFor="inv-nip" error={nipInvalid ? 'Nieprawidłowa suma kontrolna' : undefined}>
                         <Input id="inv-nip" value={form.nip} onChange={bind('nip')} invalid={nipInvalid} inputMode="numeric" />
                    </Field>
                    <Field label="Kraj" htmlFor="inv-country">
                         <Input id="inv-country" value={form.country_code} onChange={bind('country_code')} maxLength={2} />
                    </Field>
                    <Field label="Ulica i numer" htmlFor="inv-addr1">
                         <Input id="inv-addr1" value={form.address_line1} onChange={bind('address_line1')} />
                    </Field>
                    <Field label="Kod pocztowy i miasto" htmlFor="inv-addr2">
                         <Input id="inv-addr2" value={form.address_line2 ?? ''} onChange={bind('address_line2')} />
                    </Field>
                    <Field label="Numer rachunku" htmlFor="inv-bank">
                         <Input id="inv-bank" value={form.bank_account ?? ''} onChange={bind('bank_account')} />
                    </Field>
                    <Field label="Bank" htmlFor="inv-bank-name">
                         <Input id="inv-bank-name" value={form.bank_name ?? ''} onChange={bind('bank_name')} />
                    </Field>
                    <Field label="E-mail na fakturze" htmlFor="inv-email">
                         <Input id="inv-email" type="email" value={form.email ?? ''} onChange={bind('email')} />
                    </Field>
                    <Field label="Telefon" htmlFor="inv-phone">
                         <Input id="inv-phone" value={form.phone ?? ''} onChange={bind('phone')} />
                    </Field>
                    <Field label="Domyślny termin płatności (dni)" htmlFor="inv-days">
                         <Input id="inv-days" type="number" min={0} max={365} value={form.default_payment_days} onChange={(e) => setForm((f) => ({ ...f, default_payment_days: Number(e.target.value) }))} />
                    </Field>
                    <Field label="Środowisko KSeF" htmlFor="inv-env" help={envChange ? 'Zmiana środowiska usunie zapisany token KSeF.' : undefined}>
                         <Select id="inv-env" value={form.ksef_env} onChange={(e) => setForm((f) => ({ ...f, ksef_env: e.target.value as KsefEnv }))}>
                              {(Object.keys(KSEF_ENV_LABELS) as KsefEnv[]).map((env) => (
                                   <option key={env} value={env}>
                                        {KSEF_ENV_LABELS[env]}
                                   </option>
                              ))}
                         </Select>
                    </Field>
               </div>
               <div className="flex justify-end">
                    <Button variant="primary" onClick={submit} disabled={isLoading || !form.name.trim() || !form.address_line1.trim() || !form.nip || nipInvalid}>
                         Zapisz
                    </Button>
               </div>
          </section>
     );
}
