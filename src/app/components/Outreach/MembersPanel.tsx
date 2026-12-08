'use client';

import { useState } from 'react';
import { UserPlus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Field, IconButton, Input, Select } from '@/components/ui';
import { useAddOutreachMemberMutation, useGetOutreachMembersQuery, useRemoveOutreachMemberMutation, useUpdateOutreachMemberRoleMutation } from '@/app/store/outreachApi';
import type { OutreachRole } from '@/app/types/outreachTypes';
import Loader from '@/app/components/Loader';
import { ROLE_HELP, ROLE_LABELS, errorText } from './shared';

const ROLES: OutreachRole[] = ['admin', 'sender', 'viewer'];

/**
 * Members of a space: add a Nokan user by e-mail, change roles, remove.
 *
 * @param props.workspaceId - Space.
 */
export default function MembersPanel({ workspaceId }: { workspaceId: string }) {
     const { data: members = [], isLoading } = useGetOutreachMembersQuery(workspaceId);
     const [add, { isLoading: adding }] = useAddOutreachMemberMutation();
     const [updateRole] = useUpdateOutreachMemberRoleMutation();
     const [remove] = useRemoveOutreachMemberMutation();
     const [email, setEmail] = useState('');
     const [role, setRole] = useState<OutreachRole>('sender');

     const run = async (action: () => Promise<unknown>, ok: string) => {
          try {
               await action();
               toast.success(ok);
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     if (isLoading) return <Loader />;

     return (
          <section className="flex flex-col gap-6">
               <form
                    className="grid gap-3 rounded-lg border border-border bg-bg-raised p-4 sm:grid-cols-[1fr_180px_auto] sm:items-end"
                    onSubmit={(e) => {
                         e.preventDefault();
                         void run(async () => {
                              await add({ workspaceId, email, role }).unwrap();
                              setEmail('');
                         }, 'Dodano do przestrzeni');
                    }}
               >
                    <Field label="E-mail konta w Nokanie" htmlFor="om-email">
                         <Input id="om-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="osoba@firma.pl" />
                    </Field>
                    <Field label="Rola" htmlFor="om-role" help={ROLE_HELP[role]}>
                         <Select id="om-role" value={role} onChange={(e) => setRole(e.target.value as OutreachRole)}>
                              {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                         </Select>
                    </Field>
                    <Button type="submit" variant="primary" leadingIcon={<UserPlus />} disabled={!email.trim() || adding} className="sm:mb-5">
                         Dodaj
                    </Button>
               </form>

               <ul className="divide-y divide-border rounded-lg border border-border bg-bg-raised">
                    {members.map((m) => (
                         <li key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                              <div className="min-w-0 flex-1">
                                   <p className="truncate text-body text-fg">{m.user.name || m.user.email}</p>
                                   <p className="truncate text-small text-fg-muted">{m.user.email}</p>
                              </div>
                              <Select
                                   aria-label={`Rola: ${m.user.email}`}
                                   size="sm"
                                   wrapperClassName="w-36"
                                   value={m.role}
                                   onChange={(e) => void run(() => updateRole({ id: m.id, role: e.target.value as OutreachRole, workspaceId }).unwrap(), 'Rola zmieniona')}
                              >
                                   {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                              </Select>
                              <IconButton aria-label={`Usuń ${m.user.email}`} icon={<Trash2 />} onClick={() => void run(() => remove({ id: m.id, workspaceId }).unwrap(), 'Usunięto z przestrzeni')} />
                         </li>
                    ))}
               </ul>
          </section>
     );
}
