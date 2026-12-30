'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { useGetTaskByIdQuery, useUpdateTaskMutation } from '@/app/store/apiSlice';
import { callRpc } from '@/app/store/rpcBaseQuery';
import { useLeadActions } from '@/app/hooks/useLeadActions';
import { useSelectionParam } from '@/app/hooks/useSelectionParam';
import { useTodayQueue } from '@/app/hooks/useTodayQueue';
import { RejectTaskDialog } from '@/app/components/Dashboard/RejectTaskDialog';
import MarkdownContent from '@/app/components/MarkdownContent/MarkdownContent';
import { LeadContactButtons, LeadOutcome, leadContext, leadFacts } from '@/app/components/Leads/LeadParts';
import { ListGroup, ListRow, ListSheet, ListTitle, RailSection, SheetEmpty, SheetHeading, SheetLayout, SheetLoading } from '@/components/layout';
import { Button, Kbd, SegmentedControl } from '@/components/ui';
import { buttonVariants } from '@/components/ui/button';
import { ApprovalSummaryView } from './ApprovalSummaryView';
import type { CrmDeal } from '@/app/types/crmTypes';
import { findColumn } from '@/lib/dashboard';
import { dealPath, dealPerson } from '@/lib/leads';
import { countQueue, dayKey, getAgentWork, nextItemId, type QueueFilter, type QueueGroup, type QueueItem, type QueueTask } from '@/lib/today-queue';
import { taskPath } from '@/lib/task-url';

/** Rows of a group shown before "Pokaż jeszcze". */
const GROUP_LIMIT = 8;

/**
 * Identifies the state of an item, so a handled one stays hidden until fresh data arrive
 * and shows up again when it is really back.
 *
 * @param item - Queue item.
 * @returns Key that changes with every edit of the record.
 */
function versionKey(item: QueueItem): string {
     return item.kind === 'lead' ? `${item.id}@${item.deal.next_step_at}@${item.deal.stage}` : `${item.id}@${item.task.updated_at}@${item.task.snoozed_until ?? ''}`;
}

/**
 * @param target - Event target.
 * @returns Whether the user is typing or a dialog is open, so single-key shortcuts must not fire.
 */
function isTyping(target: EventTarget | null): boolean {
     return (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) || !!document.querySelector('[role="dialog"], [role="menu"]');
}

/**
 * "Dziś": one queue of everything that waits for the user, with the chosen item beside it.
 * Every decision is saved at once, moves on to the next item and can be taken back.
 */
export function TodayWorkspace() {
     const { groups: allGroups, columns, tasks, boardTitles, userId, loading, refetch } = useTodayQueue();
     const { selected, select, close } = useSelectionParam('item');
     const [filter, setFilter] = useState<QueueFilter>('all');
     const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
     const [handled, setHandled] = useState<ReadonlySet<string>>(new Set());
     const [doneCount, setDoneCount] = useState(0);
     const [rejecting, setRejecting] = useState<QueueTask | null>(null);
     const [saving, setSaving] = useState(false);
     const [updateTask] = useUpdateTaskMutation();

     const groups = useMemo(() => allGroups.map((g) => ({ ...g, items: g.items.filter((item) => !handled.has(versionKey(item))) })).filter((g) => g.items.length > 0), [allGroups, handled]);
     const counts = useMemo(() => countQueue(groups), [groups]);
     const visible = useMemo(() => groups.filter((g) => filter === 'all' || g.kind === filter), [groups, filter]);
     const items = useMemo(() => visible.flatMap((g) => g.items), [visible]);
     // On a wide screen something is always open; a phone shows the list until a row is tapped
     const current = items.find((item) => item.id === selected) ?? items[0] ?? null;
     const openOnPhone = !!selected && items.some((item) => item.id === selected);

     /** Hides the item at once and opens the next one. */
     const leave = useCallback(
          (item: QueueItem) => {
               setHandled((set) => new Set(set).add(versionKey(item)));
               setDoneCount((n) => n + 1);
               const next = nextItemId(items, item.id);
               if (next) select(next);
               else close();
          },
          [items, select, close],
     );

     /** Brings the item back after an undo or a failed save. */
     const restore = useCallback(
          (item: QueueItem) => {
               setHandled((set) => new Set([...set].filter((key) => !key.startsWith(`${item.id}@`))));
               setDoneCount((n) => Math.max(0, n - 1));
               select(item.id);
          },
          [select],
     );

     const findLead = useCallback((deal: CrmDeal) => allGroups.flatMap((g) => g.items).find((item) => item.kind === 'lead' && item.deal.id === deal.id), [allGroups]);
     const leadActions = useLeadActions({
          onLogged: (deal) => {
               const item = findLead(deal);
               if (item) leave(item);
          },
          onRestored: (deal) => {
               const item = findLead(deal) ?? ({ id: `lead:${deal.id}` } as QueueItem);
               restore(item);
          },
     });

     /** Saves task fields, moves on, and offers to put the old values back. */
     const settle = useCallback(
          async (item: Extract<QueueItem, { task: QueueTask }>, data: Record<string, unknown>, previous: Record<string, unknown>, message: string) => {
               leave(item);
               const save = (fields: Record<string, unknown>) => updateTask({ taskId: item.task.id, data: fields, userId }).unwrap();
               try {
                    await save(data);
                    refetch();
                    toast(message, {
                         action: {
                              label: 'Cofnij',
                              onClick: async () => {
                                   await save(previous).catch(() => toast.error('Nie udało się cofnąć'));
                                   refetch();
                                   restore(item);
                              },
                         },
                    });
               } catch {
                    toast.error('Nie zapisano zmiany. Spróbuj jeszcze raz.');
                    restore(item);
               }
          },
          [leave, restore, refetch, updateTask, userId],
     );

     const accept = useCallback(
          (item: QueueItem) => {
               if (item.kind === 'lead') return;
               const done = findColumn(columns, item.task.board_id, 'done');
               return settle(
                    item,
                    { completed: true, ...(done && { column_id: done.id }) },
                    { completed: false, ...(item.task.column_id && { column_id: item.task.column_id }) },
                    item.kind === 'approval' ? `${item.task.key ?? 'Karta'} zaakceptowana.` : 'Zrobione.',
               );
          },
          [columns, settle],
     );

     const snooze = useCallback(
          (item: QueueItem) => {
               if (item.kind === 'lead') return;
               const tomorrow = new Date();
               tomorrow.setDate(tomorrow.getDate() + 1);
               return settle(item, { snoozed_until: dayKey(tomorrow) }, { snoozed_until: null }, 'Wróci jutro.');
          },
          [settle],
     );

     const backColumn = rejecting ? (findColumn(columns, rejecting.board_id, 'progress') ?? findColumn(columns, rejecting.board_id, 'queue')) : undefined;
     const reject = async (reason: string) => {
          const item = items.find((x) => x.kind !== 'lead' && x.task.id === rejecting?.id);
          if (!rejecting || !item) return;
          const task = rejecting;
          setSaving(true);
          try {
               const { commentId } = await callRpc('rejectTask', { taskId: task.id, columnId: backColumn?.id ?? null, reason });
               setRejecting(null);
               leave(item);
               refetch();
               toast(`${task.key ?? 'Karta'} wraca do agenta.`, {
                    action: {
                         label: 'Cofnij',
                         onClick: async () => {
                              try {
                                   await updateTask({ taskId: task.id, data: { column_id: task.column_id, agent_output_url: task.agent_output_url ?? null }, userId }).unwrap();
                                   await callRpc('deleteTaskComment', { commentId });
                              } catch {
                                   toast.error('Nie udało się cofnąć');
                              }
                              refetch();
                              restore(item);
                         },
                    },
               });
          } catch {
               toast.error('Nie udało się odrzucić karty. Spróbuj jeszcze raz.');
          } finally {
               setSaving(false);
          }
     };

     useEffect(() => {
          const onKey = (event: KeyboardEvent) => {
               if (event.metaKey || event.ctrlKey || event.altKey || !current || isTyping(event.target)) return;
               const step = event.key === 'ArrowDown' || event.key === 'j' ? 1 : event.key === 'ArrowUp' || event.key === 'k' ? -1 : 0;
               if (step) {
                    event.preventDefault();
                    const next = items[Math.max(0, Math.min(items.length - 1, items.indexOf(current) + step))];
                    select(next.id);
                    const group = visible.find((g) => g.items.includes(next));
                    if (group) setExpanded((set) => (group.items.indexOf(next) >= GROUP_LIMIT ? new Set(set).add(group.id) : set));
                    requestAnimationFrame(() => document.querySelector('[data-selected]')?.scrollIntoView({ block: 'nearest' }));
               } else if (event.key === 'a' && !event.repeat) accept(current);
          };
          window.addEventListener('keydown', onKey);
          return () => window.removeEventListener('keydown', onKey);
     }, [current, items, visible, select, accept]);

     const withCount = (label: string, count: number) => (loading ? label : `${label} ${count}`);
     const rail = <TodayRail groups={allGroups} work={getAgentWork(columns, tasks as QueueTask[], new Set(allGroups.flatMap((g) => g.items.flatMap((i) => (i.kind === 'approval' ? [i.task.id] : [])))))} boardTitles={boardTitles} doneCount={doneCount} />;

     return (
          <>
               <ListSheet
                    label="Kolejka"
                    backLabel="Dziś"
                    open={openOnPhone}
                    onBack={close}
                    loading={loading}
                    header={
                         <>
                              <ListTitle aside={!loading && <span>{counts.all === 0 ? 'nic nie czeka' : `${counts.all} czeka na Ciebie`}</span>}>Dziś</ListTitle>
                              <div className="-mx-1 overflow-x-auto px-1 py-0.5 [scrollbar-width:none]">
                                   <SegmentedControl<QueueFilter>
                                        aria-label="Co pokazać"
                                        value={filter}
                                        onChange={setFilter}
                                        options={[
                                             { value: 'all', label: 'Wszystko' },
                                             { value: 'lead', label: withCount('Leady', counts.lead) },
                                             { value: 'approval', label: withCount('Akceptacje', counts.approval) },
                                             { value: 'self', label: withCount('Moje', counts.self) },
                                        ]}
                                   />
                              </div>
                         </>
                    }
                    sheet={
                         loading ? (
                              <SheetLoading />
                         ) : !current ? (
                              <SheetEmpty title={filter === 'all' ? 'Czysto na dziś' : 'Tu nic nie czeka'}>{filter === 'all' ? 'Nic na Ciebie nie czeka. Nowy lead pojawi się tu sam.' : 'Zmień filtr, żeby zobaczyć resztę kolejki.'}</SheetEmpty>
                         ) : current.kind === 'lead' ? (
                              <LeadToday key={current.id} deal={current.deal} rail={rail} onLog={leadActions.log} />
                         ) : (
                              <TaskToday key={current.id} item={current} board={boardTitles[current.task.board_id]} rail={rail} onAccept={() => accept(current)} onReject={() => setRejecting(current.task)} onLater={() => snooze(current)} />
                         )
                    }
               >
                    {visible.map((group) => {
                         const open = expanded.has(group.id);
                         const rows = open ? group.items : group.items.slice(0, GROUP_LIMIT);
                         const hidden = group.items.length - rows.length;
                         return (
                              <ListGroup key={group.id} title={group.title} count={group.items.length}>
                                   {rows.map((item) => (
                                        <ListRow key={item.id} title={item.title} subtitle={item.subtitle} time={item.time} late={item.late} waiting={item.kind === 'lead'} selected={current?.id === item.id} onSelect={() => select(item.id)} />
                                   ))}
                                   {hidden > 0 && (
                                        <button type="button" onClick={() => setExpanded((set) => new Set(set).add(group.id))} className="h-9 cursor-pointer pr-3 pl-8 text-small text-fg-muted underline underline-offset-[3px] hover:text-fg max-md:h-11">
                                             Pokaż jeszcze {hidden}
                                        </button>
                                   )}
                              </ListGroup>
                         );
                    })}
                    {!loading && items.length === 0 && <p className="px-5 py-8 text-fg-muted md:px-3">Nic tu nie czeka.</p>}
               </ListSheet>
               <RejectTaskDialog taskTitle={rejecting ? rejecting.title || '' : null} backColumnTitle={backColumn?.title} busy={saving} onCancel={() => setRejecting(null)} onConfirm={reject} />
          </>
     );
}

/** Props of {@link LeadToday}. */
interface LeadTodayProps {
     deal: CrmDeal;
     rail: React.ReactNode;
     onLog: ReturnType<typeof useLeadActions>['log'];
}

/** A lead to call back: number, message and the result of the call. */
function LeadToday({ deal, rail, onLog }: LeadTodayProps) {
     return (
          <SheetLayout rail={rail}>
               <SheetHeading context={leadContext(deal)}>{dealPerson(deal)}</SheetHeading>
               <LeadContactButtons deal={deal} />
               {(deal.title !== dealPerson(deal) || deal.notes) && (
                    <div className="flex flex-col gap-2">
                         {deal.title !== dealPerson(deal) && <p className="font-[550] text-fg">{deal.title}</p>}
                         {deal.notes && <p className="text-[17px] leading-[26px] break-words whitespace-pre-line text-fg">{deal.notes}</p>}
                    </div>
               )}
               <dl className="grid grid-cols-[110px_1fr] gap-y-2 md:grid-cols-[130px_1fr]">
                    {leadFacts(deal).map((fact) => (
                         <div key={fact.label} className="contents">
                              <dt className="text-fg-muted">{fact.label}</dt>
                              <dd className="break-words text-fg">{fact.value}</dd>
                         </div>
                    ))}
               </dl>
               <div className="border-t border-border pt-5">
                    <LeadOutcome onLog={(outcome, next, note) => onLog(deal, outcome, next, note)} />
               </div>
               <Link href={dealPath(deal.id)} className="self-start text-fg-muted underline underline-offset-[3px] hover:text-fg">
                    Historia i dane leada
               </Link>
          </SheetLayout>
     );
}

/** Props of {@link TaskToday}. */
interface TaskTodayProps {
     item: Extract<QueueItem, { task: QueueTask }>;
     board?: string;
     rail: React.ReactNode;
     onAccept: () => void;
     onReject: () => void;
     onLater: () => void;
}

/** A card to accept, or a task only the user can do. */
function TaskToday({ item, board, rail, onAccept, onReject, onLater }: TaskTodayProps) {
     const { task } = item;
     const approval = item.kind === 'approval';
     const { data: detail } = useGetTaskByIdQuery({ taskId: task.id }, { skip: approval });
     const context = [board, item.late && item.time ? (approval ? `czeka ${item.time}` : `termin ${item.time}`) : null].filter(Boolean).join(', ');

     return (
          <SheetLayout
               rail={rail}
               bar={
                    <>
                         <Button variant="decision" size="lg" className="h-11 px-5 max-md:h-[52px] max-md:flex-1" onClick={onAccept}>
                              {approval ? 'Akceptuj' : 'Zrobione'} <Kbd className="max-md:hidden">A</Kbd>
                         </Button>
                         {approval && (
                              <Button variant="secondary" className="h-11 max-md:h-[52px]" onClick={onReject}>
                                   <span>
                                        Odrzuć<span className="max-md:sr-only"> z powodem</span>
                                   </span>
                              </Button>
                         )}
                         <Button variant="ghost" className="h-11 max-md:h-[52px]" onClick={onLater}>
                              Jutro
                         </Button>
                    </>
               }
          >
               <SheetHeading context={context}>{task.title || 'Bez tytułu'}</SheetHeading>
               {approval ? <ApprovalSummaryView taskId={task.id} /> : detail?.description ? <MarkdownContent content={detail.description} /> : null}
               <div className="flex flex-wrap gap-2.5">
                    {task.agent_output_url && (
                         <a href={task.agent_output_url} target="_blank" rel="noreferrer" className={buttonVariants({ variant: 'secondary', size: 'md', className: 'md:h-10' })}>
                              Otwórz wynik
                         </a>
                    )}
                    <Link href={taskPath(task.board_id, task.key || task.id)} className={buttonVariants({ variant: 'secondary', size: 'md', className: 'md:h-10' })}>
                         Cała karta {task.key}
                    </Link>
               </div>
          </SheetLayout>
     );
}

/** Props of {@link TodayRail}. */
interface TodayRailProps {
     groups: QueueGroup[];
     work: QueueTask[];
     boardTitles: Record<string, string>;
     doneCount: number;
}

/** Rail of the day: calls planned for an hour, what agents work on and how much was settled. */
function TodayRail({ groups, work, boardTitles, doneCount }: TodayRailProps) {
     const now = new Date();
     const calls = groups
          .flatMap((g) => g.items.flatMap((item) => (item.kind === 'lead' && item.deal.next_step_at && item.deal.first_contact_at ? [item.deal] : [])))
          .filter((deal) => dayKey(new Date(deal.next_step_at!)) === dayKey(now))
          .sort((a, b) => a.next_step_at!.localeCompare(b.next_step_at!));

     return (
          <>
               <RailSection title={now.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, (c) => c.toUpperCase())}>
                    {calls.length === 0 && <p className="text-fg-muted">Żadnych rozmów na godzinę.</p>}
                    {calls.map((deal) => (
                         <div key={deal.id} className="grid grid-cols-[44px_1fr]">
                              <span className="text-fg-muted tabular-nums">{new Date(deal.next_step_at!).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}</span>
                              <span>{dealPerson(deal)}</span>
                         </div>
                    ))}
               </RailSection>
               {work.length > 0 && (
                    <RailSection title="Agenci pracują nad">
                         {work.slice(0, 4).map((task) => (
                              <Link key={task.id} href={taskPath(task.board_id, task.key || task.id)} className="group">
                                   <div className="line-clamp-2 group-hover:underline">{task.title}</div>
                                   <div className="text-fg-muted">{[boardTitles[task.board_id], task.key].filter(Boolean).join(', ')}</div>
                              </Link>
                         ))}
                    </RailSection>
               )}
               {doneCount > 0 && (
                    <section className="mt-auto flex flex-col">
                         <span className="text-title text-fg tabular-nums">{doneCount}</span>
                         <span className="text-fg-muted">załatwione w tej sesji</span>
                    </section>
               )}
          </>
     );
}
