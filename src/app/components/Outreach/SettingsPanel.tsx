'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button, Dialog, Field, Input, Textarea } from '@/components/ui';
import { useDeleteOutreachWorkspaceMutation, useGetOutreachAccessQuery, useUpdateOutreachWorkspaceMutation } from '@/app/store/outreachApi';
import type { OutreachWorkspace } from '@/app/types/outreachTypes';
import { errorText } from './shared';

/**
 * Name, privacy link and legal footer of a space; owners can also delete it.
 *
 * @param props.workspace - The space.
 */
export default function SettingsPanel({ workspace }: { workspace: OutreachWorkspace }) {
     const router = useRouter();
     const { data: access } = useGetOutreachAccessQuery();
     const [update, { isLoading }] = useUpdateOutreachWorkspaceMutation();
     const [remove, { isLoading: removing }] = useDeleteOutreachWorkspaceMutation();
     const [name, setName] = useState(workspace.name);
     const [privacyUrl, setPrivacyUrl] = useState(workspace.privacy_url ?? '');
     const [footer, setFooter] = useState(workspace.legal_footer ?? '');
     const [confirmOpen, setConfirmOpen] = useState(false);

     const save = async () => {
          try {
               await update({ id: workspace.id, data: { name, privacy_url: privacyUrl || null, legal_footer: footer || null } }).unwrap();
               toast.success('Zapisano');
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     const destroy = async () => {
          try {
               await remove(workspace.id).unwrap();
               router.replace('/outreach');
          } catch (err) {
               toast.error(errorText(err, 'Nie udało się usunąć'));
          }
     };

     return (
          <section className="flex max-w-xl flex-col gap-4">
               <Field label="Nazwa" htmlFor="ows-set-name">
                    <Input id="ows-set-name" value={name} onChange={(e) => setName(e.target.value)} />
               </Field>
               <Field label="Link do polityki prywatności" htmlFor="ows-set-privacy" help="Trafia do stopki każdego maila.">
                    <Input id="ows-set-privacy" value={privacyUrl} onChange={(e) => setPrivacyUrl(e.target.value)} />
               </Field>
               <Field label="Stopka prawna" htmlFor="ows-set-footer" help="Np. nazwa firmy, adres, NIP. Dodawana pod podpisem.">
                    <Textarea id="ows-set-footer" rows={3} value={footer} onChange={(e) => setFooter(e.target.value)} />
               </Field>
               <div className="flex justify-between gap-3">
                    {access?.canCreate ? (
                         <Button variant="danger" onClick={() => setConfirmOpen(true)}>Usuń przestrzeń</Button>
                    ) : (
                         <span />
                    )}
                    <Button variant="primary" onClick={save} disabled={!name.trim() || isLoading}>Zapisz</Button>
               </div>

               <Dialog
                    open={confirmOpen}
                    onClose={() => setConfirmOpen(false)}
                    size="confirm"
                    title={`Usunąć przestrzeń ${workspace.name}?`}
                    description="Znikną skrzynki, sekwencje, historia wysyłek i lista blokad tej przestrzeni. Kontakty w CRM zostają."
                    footer={
                         <>
                              <Button onClick={() => setConfirmOpen(false)}>Anuluj</Button>
                              <Button variant="danger-solid" onClick={destroy} disabled={removing}>Usuń</Button>
                         </>
                    }
               />
          </section>
     );
}
