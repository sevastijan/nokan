'use client';

import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { toast } from 'sonner';
import { Badge, Button, Field, Input } from '@/components/ui';
import { useGetOutreachGoogleClientQuery, useSaveOutreachGoogleClientMutation } from '@/app/store/outreachApi';
import { errorText } from './shared';

/**
 * Owner-only card: the Google OAuth client used to connect Gmail mailboxes.
 * The secret is write-only; the server never sends it back.
 */
export default function GoogleClientCard() {
     const { data: info } = useGetOutreachGoogleClientQuery();
     const [save, { isLoading }] = useSaveOutreachGoogleClientMutation();
     const [editing, setEditing] = useState(false);
     const [clientId, setClientId] = useState('');
     const [clientSecret, setClientSecret] = useState('');

     if (!info) return null;
     const showForm = editing || (!info.configured && info.source !== 'env');

     const submit = async () => {
          try {
               await save({ clientId, clientSecret }).unwrap();
               toast.success('Zapisano klienta Google');
               setEditing(false);
               setClientSecret('');
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     return (
          <section className="mb-6 rounded-lg border border-border bg-bg-raised p-4">
               <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                         <KeyRound className="size-4 text-fg-muted" />
                         <span className="text-body font-medium text-fg">Połączenie z Google (Gmail)</span>
                         <Badge tone={info.configured ? 'accent' : 'warning'}>{info.configured ? 'gotowe' : 'brak klienta'}</Badge>
                    </div>
                    {info.configured && info.source === 'settings' && !editing && (
                         <Button size="sm" variant="ghost" onClick={() => { setClientId(info.clientId ?? ''); setEditing(true); }}>
                              Zmień
                         </Button>
                    )}
               </div>
               {showForm && (
                    <div className="mt-4 flex flex-col gap-3">
                         <p className="text-small text-fg-muted">
                              Google Cloud Console, APIs &amp; Services, Credentials: klient OAuth typu „Web application”. Authorized redirect URI:{' '}
                              <code className="rounded bg-bg-active px-1 break-all text-fg">{info.redirectUri}</code>
                         </p>
                         <div className="grid gap-3 sm:grid-cols-2">
                              <Field label="Client ID" htmlFor="og-id">
                                   <Input id="og-id" value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="123-abc.apps.googleusercontent.com" autoComplete="off" />
                              </Field>
                              <Field label="Client secret" htmlFor="og-secret">
                                   <Input id="og-secret" type="password" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} autoComplete="new-password" />
                              </Field>
                         </div>
                         <div className="flex justify-end gap-2">
                              {editing && <Button onClick={() => setEditing(false)}>Anuluj</Button>}
                              <Button variant="primary" onClick={submit} disabled={!clientId.trim() || !clientSecret.trim() || isLoading}>Zapisz</Button>
                         </div>
                    </div>
               )}
          </section>
     );
}
