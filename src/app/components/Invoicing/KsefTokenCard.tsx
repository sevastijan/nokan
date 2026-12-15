'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Badge, Button, Field, Input } from '@/components/ui';
import { useClearInvoiceKsefTokenMutation, useSetInvoiceKsefTokenMutation } from '@/app/store/invoicingApi';
import type { InvoiceSeller } from '@/app/types/invoicingTypes';
import { errorText, formatDateTime, KSEF_ENV_LABELS } from './shared';

/**
 * KSeF token: pasted once, stored encrypted, never shown again.
 *
 * @param props.seller - Saved seller.
 */
export default function KsefTokenCard({ seller }: { seller: InvoiceSeller }) {
     const [setToken, { isLoading }] = useSetInvoiceKsefTokenMutation();
     const [clearToken, { isLoading: clearing }] = useClearInvoiceKsefTokenMutation();
     const [token, setValue] = useState('');

     const submit = async () => {
          try {
               await setToken({ token }).unwrap();
               setValue('');
               toast.success('Token KSeF zapisany');
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     const clear = async () => {
          try {
               await clearToken().unwrap();
               toast.success('Token KSeF usunięty');
          } catch (err) {
               toast.error(errorText(err, 'Nie udało się usunąć'));
          }
     };

     return (
          <section className="flex flex-col gap-4">
               <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-heading font-semibold text-fg">Token KSeF</h2>
                    <Badge tone={seller.ksef_env === 'prod' ? 'warning' : 'info'}>{KSEF_ENV_LABELS[seller.ksef_env]}</Badge>
                    {seller.ksef_token_set ? <Badge tone="accent">zapisany {formatDateTime(seller.ksef_token_set_at)}</Badge> : <Badge tone="outline">brak</Badge>}
               </div>
               <p className="text-small text-fg-muted">
                    Wygeneruj token w Aplikacji Podatnika KSeF dla wybranego środowiska, z uprawnieniami tylko do wystawiania i odczytu faktur. Token jest szyfrowany i nie wraca do przeglądarki.
               </p>
               <Field label={seller.ksef_token_set ? 'Nowy token (zastąpi zapisany)' : 'Token'} htmlFor="inv-ksef-token">
                    <Input id="inv-ksef-token" type="password" autoComplete="off" value={token} onChange={(e) => setValue(e.target.value)} />
               </Field>
               <div className="flex justify-between gap-3">
                    {seller.ksef_token_set ? (
                         <Button variant="danger" onClick={clear} disabled={clearing}>
                              Usuń token
                         </Button>
                    ) : (
                         <span />
                    )}
                    <Button variant="primary" onClick={submit} disabled={isLoading || token.trim().length < 20}>
                         Zapisz token
                    </Button>
               </div>
          </section>
     );
}
