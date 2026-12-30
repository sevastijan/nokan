'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useAddTaskMutation, useCreateCrmCompanyMutation, useCreateCrmContactMutation, useCreateCrmDealMutation, useGetDashboardOverviewQuery, useGetMyBoardsQuery } from '@/app/store/apiSlice';
import { useDisplayUser } from '@/app/hooks/useDisplayUser';
import { useNavAccess } from '@/app/hooks/useNavAccess';
import { Button, Dialog, Field, Input, SegmentedControl, Select, Textarea } from '@/components/ui';
import { findColumn } from '@/lib/dashboard';
import { dealPath } from '@/lib/leads';
import { taskPath } from '@/lib/task-url';
import { dayKey } from '@/lib/today-queue';

/** What can be added. */
type QuickAddKind = 'task' | 'lead';

/** Remembers the board used last, so most tasks need only a title. */
const LAST_BOARD_KEY = 'nokan_quick_add_board';

/** Props of {@link QuickAddDialog}. */
export interface QuickAddDialogProps {
     open: boolean;
     onClose: () => void;
     /** Fixed kind; without it the user chooses. */
     kind?: QuickAddKind;
     /** Text a task starts from, e.g. a chat message; what does not fit in the title goes to the description. */
     initialTitle?: string;
     /** Deadline a task starts with (yyyy-mm-dd), e.g. the day clicked in the calendar. */
     initialDay?: string;
}

/** Adds a task or a lead from anywhere with as few fields as possible. */
export function QuickAddDialog({ open, onClose, kind, initialTitle, initialDay }: QuickAddDialogProps) {
     const { isOwner } = useNavAccess();
     const [chosen, setChosen] = useState<QuickAddKind>('task');
     const active = kind ?? (isOwner ? chosen : 'task');

     return (
          <Dialog open={open} onClose={onClose} size="form" title={active === 'lead' ? 'Nowy lead' : 'Nowe zadanie'}>
               <div className="flex flex-col gap-4">
                    {!kind && isOwner && (
                         <SegmentedControl<QuickAddKind>
                              aria-label="Co dodać"
                              value={chosen}
                              onChange={setChosen}
                              options={[
                                   { value: 'task', label: 'Zadanie' },
                                   { value: 'lead', label: 'Lead' },
                              ]}
                         />
                    )}
                    {active === 'lead' ? <LeadFields onDone={onClose} /> : <TaskFields onDone={onClose} source={initialTitle} day={initialDay} />}
               </div>
          </Dialog>
     );
}

/** Longest title taken from a message. */
const TITLE_LIMIT = 120;

/** Title, board and a deadline: "do it today", or the given day. */
function TaskFields({ onDone, source = '', day }: { onDone: () => void; source?: string; day?: string }) {
     const router = useRouter();
     const { currentUser } = useDisplayUser();
     const { data: boards = [] } = useGetMyBoardsQuery(currentUser?.id ?? '', { skip: !currentUser?.id });
     const boardIds = useMemo(() => boards.map((b) => b.id), [boards]);
     const { data: overview, refetch } = useGetDashboardOverviewQuery(boardIds, { skip: boardIds.length === 0 });
     const [addTask, { isLoading }] = useAddTaskMutation();
     const [title, setTitle] = useState(() => source.trim().split('\n')[0].slice(0, TITLE_LIMIT));
     const [boardId, setBoardId] = useState('');
     const [today, setToday] = useState(false);
     const [deadline, setDeadline] = useState(day ?? '');

     useEffect(() => {
          if (boardId || boards.length === 0) return;
          const last = localStorage.getItem(LAST_BOARD_KEY);
          setBoardId(boards.find((b) => b.id === last)?.id ?? boards[0].id);
     }, [boards, boardId]);

     const column = overview ? (findColumn(overview.columns, boardId, 'queue') ?? overview.columns.find((c) => c.board_id === boardId)) : undefined;
     const noColumn = !!overview && !!boardId && !column;

     const submit = async (event: React.FormEvent) => {
          event.preventDefault();
          if (!title.trim() || !column) return;
          try {
               const task = await addTask({
                    title: title.trim(),
                    ...(source.trim().length > title.trim().length && { description: source.trim() }),
                    board_id: boardId,
                    column_id: column.id,
                    created_by: currentUser?.id,
                    ...(today && { due_date: dayKey(new Date()), user_id: currentUser?.id }),
                    ...(day && deadline && { due_date: deadline }),
               }).unwrap();
               localStorage.setItem(LAST_BOARD_KEY, boardId);
               refetch();
               onDone();
               toast('Zadanie dodane.', { action: { label: 'Otwórz', onClick: () => router.push(taskPath(boardId, task.key || task.id)) } });
          } catch {
               toast.error('Nie dodano zadania. Spróbuj jeszcze raz.');
          }
     };

     return (
          <form onSubmit={submit} className="flex flex-col gap-4">
               <Field label="Co zrobić" htmlFor="quick-title">
                    <Input id="quick-title" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />
               </Field>
               <Field label="Tablica" htmlFor="quick-board" error={noColumn ? 'Ta tablica nie ma kolumn. Wybierz inną.' : undefined}>
                    <Select id="quick-board" value={boardId} onChange={(e) => setBoardId(e.target.value)}>
                         {boards.map((b) => (
                              <option key={b.id} value={b.id}>
                                   {b.title}
                              </option>
                         ))}
                    </Select>
               </Field>
               {day ? (
                    <Field label="Termin" htmlFor="quick-deadline">
                         <Input id="quick-deadline" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
                    </Field>
               ) : (
                    <label className="flex min-h-control cursor-pointer items-center gap-2.5 text-fg">
                         <input type="checkbox" checked={today} onChange={(e) => setToday(e.target.checked)} className="size-[18px] accent-fg" />
                         Zrobię to dziś
                    </label>
               )}
               <Button type="submit" variant="primary" className="h-11 self-end px-5 max-md:w-full" disabled={!title.trim() || !column || isLoading}>
                    Dodaj zadanie
               </Button>
          </form>
     );
}

/** Name, phone, e-mail and what the person wants; the lead lands on top of "Oddzwoń". */
function LeadFields({ onDone }: { onDone: () => void }) {
     const router = useRouter();
     const [createCompany] = useCreateCrmCompanyMutation();
     const [createContact] = useCreateCrmContactMutation();
     const [createDeal] = useCreateCrmDealMutation();
     const [form, setForm] = useState({ name: '', phone: '', email: '', subject: '', notes: '' });
     const [saving, setSaving] = useState(false);
     const set = (field: keyof typeof form) => (event: { target: { value: string } }) => setForm((f) => ({ ...f, [field]: event.target.value }));
     const reachable = !!(form.phone.trim() || form.email.trim());

     const submit = async (event: React.FormEvent) => {
          event.preventDefault();
          const name = form.name.trim();
          if (!name || !reachable) return;
          setSaving(true);
          try {
               const reach = { phone: form.phone.trim() || null, email: form.email.trim() || null };
               const [first, ...rest] = name.split(/\s+/);
               const company = await createCompany({ name, ...reach }).unwrap();
               const contact = await createContact({ company_id: company.id, first_name: first, last_name: rest.join(' '), ...reach }).unwrap();
               const deal = await createDeal({ title: form.subject.trim() || name, company_id: company.id, contact_id: contact.id, stage: 'lead', value: 0, value_max: 0, currency: 'PLN', probability: 10, notes: form.notes.trim() || null }).unwrap();
               onDone();
               toast('Lead dodany do „Oddzwoń”.', { action: { label: 'Otwórz', onClick: () => router.push(dealPath(deal.id)) } });
          } catch {
               toast.error('Nie dodano leada. Spróbuj jeszcze raz.');
          } finally {
               setSaving(false);
          }
     };

     return (
          <form onSubmit={submit} className="flex flex-col gap-4">
               <Field label="Imię i nazwisko albo firma" htmlFor="quick-name">
                    <Input id="quick-name" autoFocus autoComplete="off" value={form.name} onChange={set('name')} />
               </Field>
               <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Telefon" htmlFor="quick-phone">
                         <Input id="quick-phone" type="tel" inputMode="tel" autoComplete="off" value={form.phone} onChange={set('phone')} />
                    </Field>
                    <Field label="E-mail" htmlFor="quick-email">
                         <Input id="quick-email" type="email" autoComplete="off" value={form.email} onChange={set('email')} />
                    </Field>
               </div>
               <Field label="Czego szuka" htmlFor="quick-subject">
                    <Input id="quick-subject" value={form.subject} onChange={set('subject')} placeholder="np. klimatyzacja do 2 pokoi" />
               </Field>
               <Field label="Szczegóły" htmlFor="quick-notes">
                    <Textarea id="quick-notes" rows={3} value={form.notes} onChange={set('notes')} />
               </Field>
               <div className="flex flex-wrap items-center justify-end gap-3">
                    {form.name.trim() && !reachable && <p className="flex-1 text-small text-fg-muted">Podaj telefon albo e-mail.</p>}
                    <Button type="submit" variant="primary" className="h-11 px-5 max-md:w-full" disabled={!form.name.trim() || !reachable || saving}>
                         Dodaj leada
                    </Button>
               </div>
          </form>
     );
}
