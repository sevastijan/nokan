'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Plus, Send, Users, Inbox, ListOrdered } from 'lucide-react';
import { toast } from 'sonner';
import { Badge, Button, Dialog, EmptyState, Field, Input } from '@/components/ui';
import { useCreateOutreachWorkspaceMutation, useGetOutreachAccessQuery, useGetOutreachWorkspacesQuery } from '@/app/store/outreachApi';
import Loader from '@/app/components/Loader';
import { ROLE_LABELS, errorText } from './shared';
import GoogleClientCard from './GoogleClientCard';

/**
 * Outreach home: the spaces the caller belongs to, one per product, and for
 * owners a button to create a new one.
 */
export default function WorkspaceList() {
     const { data: access } = useGetOutreachAccessQuery();
     const { data: workspaces = [], isLoading } = useGetOutreachWorkspacesQuery();
     const [open, setOpen] = useState(false);

     if (isLoading) return <Loader />;

     return (
          <>
               {access?.canCreate && <GoogleClientCard />}
               <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-body text-fg-muted">Przestrzeń to jeden produkt: własne skrzynki, sekwencje, lista blokad i ludzie z dostępem.</p>
                    {access?.canCreate && (
                         <Button variant="primary" leadingIcon={<Plus />} onClick={() => setOpen(true)}>
                              Nowa przestrzeń
                         </Button>
                    )}
               </div>

               {workspaces.length === 0 ? (
                    <EmptyState icon={<Send />} title="Brak przestrzeni" description={access?.canCreate ? 'Utwórz przestrzeń dla produktu, z którego chcesz wysyłać.' : 'Poproś admina o dodanie do przestrzeni.'} />
               ) : (
                    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                         {workspaces.map((ws) => (
                              <li key={ws.id}>
                                   <Link
                                        href={`/outreach/${ws.id}`}
                                        className="flex h-full flex-col gap-3 rounded-lg border border-border bg-bg-raised p-4 transition-colors hover:bg-bg-hover focus-visible:outline-2 focus-visible:outline-accent"
                                   >
                                        <div className="flex items-start justify-between gap-2">
                                             <span className="text-body font-medium text-fg">{ws.name}</span>
                                             <Badge>{ROLE_LABELS[ws.my_role]}</Badge>
                                        </div>
                                        <div className="flex gap-4 text-small text-fg-muted">
                                             <span className="inline-flex items-center gap-1.5"><Inbox className="size-3.5" />{ws.mailbox_count} skrzynek</span>
                                             <span className="inline-flex items-center gap-1.5"><ListOrdered className="size-3.5" />{ws.sequence_count} sekwencji</span>
                                             <span className="inline-flex items-center gap-1.5"><Users className="size-3.5" />{ws.member_count}</span>
                                        </div>
                                   </Link>
                              </li>
                         ))}
                    </ul>
               )}

               <CreateWorkspaceDialog open={open} onClose={() => setOpen(false)} />
          </>
     );
}

/**
 * Dialog that creates a space.
 *
 * @param props.open - Whether it is shown.
 * @param props.onClose - Called when closed.
 */
function CreateWorkspaceDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
     const [create, { isLoading }] = useCreateOutreachWorkspaceMutation();
     const [name, setName] = useState('');
     const [privacyUrl, setPrivacyUrl] = useState('');

     const submit = async () => {
          try {
               await create({ name, privacy_url: privacyUrl || null }).unwrap();
               toast.success('Przestrzeń utworzona');
               setName('');
               setPrivacyUrl('');
               onClose();
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     return (
          <Dialog
               open={open}
               onClose={onClose}
               title="Nowa przestrzeń"
               footer={
                    <>
                         <Button onClick={onClose}>Anuluj</Button>
                         <Button variant="primary" onClick={submit} disabled={!name.trim() || isLoading}>
                              Utwórz
                         </Button>
                    </>
               }
          >
               <div className="flex flex-col gap-4">
                    <Field label="Nazwa produktu" htmlFor="ows-name">
                         <Input id="ows-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="HeyWesele" autoFocus />
                    </Field>
                    <Field label="Link do polityki prywatności" htmlFor="ows-privacy" help="Trafia do stopki maili (obowiązek informacyjny RODO).">
                         <Input id="ows-privacy" value={privacyUrl} onChange={(e) => setPrivacyUrl(e.target.value)} placeholder="https://heywesele.pl/polityka-prywatnosci" />
                    </Field>
               </div>
          </Dialog>
     );
}
