'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Badge, Button, Field, Input } from '@/components/ui';
import { useGetNewsletterSettingsQuery, useSaveNewsletterResendKeyMutation, useSaveNewsletterWebhookSecretMutation } from '@/app/store/newsletterApi';
import { errorText } from '@/app/components/Outreach/shared';

/**
 * Connection of a space to Resend: the admin pastes the API key once; the key
 * is stored encrypted and never shown again.
 *
 * @param props.workspaceId - Space.
 */
export default function ResendCard({ workspaceId }: { workspaceId: string }) {
     const { data } = useGetNewsletterSettingsQuery(workspaceId);
     const [save, { isLoading }] = useSaveNewsletterResendKeyMutation();
     const [key, setKey] = useState('');
     const [editing, setEditing] = useState(false);
     const [saveSecret, { isLoading: savingSecret }] = useSaveNewsletterWebhookSecretMutation();
     const [secret, setSecret] = useState('');
     if (!data) return null;

     const submitSecret = async () => {
          try {
               await saveSecret({ workspaceId, secret }).unwrap();
               toast.success('Zapisano sekret webhooka');
               setSecret('');
          } catch (err) {
               toast.error(errorText(err));
          }
     };
     const showForm = !data.resend_configured || editing;

     const submit = async () => {
          try {
               await save({ workspaceId, apiKey: key }).unwrap();
               toast.success('Zapisano klucz Resend');
               setKey('');
               setEditing(false);
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     return (
          <section className="flex flex-col gap-3 rounded-lg border border-border bg-bg-raised p-4">
               <div className="flex items-center gap-3">
                    <h2 className="text-body font-medium text-fg">Wysyłka przez Resend</h2>
                    <Badge tone={data.resend_configured ? 'accent' : 'warning'}>{data.resend_configured ? 'połączono' : 'brak klucza'}</Badge>
                    {!showForm && <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setEditing(true)}>Zmień klucz</Button>}
               </div>
               {showForm && (
                    <>
                         <Field label="Klucz API Resend" htmlFor="nl-resend-key" help="Resend, API Keys, uprawnienie Sending access. Domena nadawcy musi być zweryfikowana w Resend. Klucz zapisujemy zaszyfrowany i nie pokazujemy go ponownie.">
                              <Input id="nl-resend-key" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="re_..." />
                         </Field>
                         <div className="flex justify-end gap-2">
                              {editing && <Button onClick={() => { setEditing(false); setKey(''); }}>Anuluj</Button>}
                              <Button variant="primary" onClick={submit} disabled={isLoading || !key.trim()}>Zapisz klucz</Button>
                         </div>
                    </>
               )}
               <div className="flex flex-col gap-3 border-t border-border pt-3">
                    <div className="flex items-center gap-3">
                         <h3 className="text-body font-medium text-fg">Odbicia i zgłoszenia spamu</h3>
                         <Badge tone={data.webhook_configured ? 'accent' : 'outline'}>{data.webhook_configured ? 'webhook działa' : 'brak webhooka'}</Badge>
                    </div>
                    <Field label="Adres webhooka do wklejenia w Resend" htmlFor="nl-webhook-url" help="Resend, Webhooks, Add endpoint: zdarzenia email.delivered, email.bounced, email.complained. Odbite adresy i zgłoszenia spamu znikną z listy same.">
                         <Input id="nl-webhook-url" readOnly value={data.webhook_url} onFocus={(e) => e.target.select()} className="font-mono" />
                    </Field>
                    <Field label="Signing secret z Resend" htmlFor="nl-webhook-secret">
                         <Input id="nl-webhook-secret" type="password" autoComplete="off" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={data.webhook_configured ? 'zapisany, wklej nowy żeby zmienić' : 'whsec_...'} />
                    </Field>
                    <div className="flex justify-end">
                         <Button onClick={submitSecret} disabled={savingSecret || !secret.trim()}>Zapisz sekret</Button>
                    </div>
               </div>
          </section>
     );
}
