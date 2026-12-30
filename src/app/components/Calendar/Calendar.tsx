'use client';

import { useCallback, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { format, isValid, parseISO } from 'date-fns';
import { pl } from 'date-fns/locale';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { toast } from 'sonner';
import { useGetCrmDealsQuery, useUpdateTaskMutation } from '@/app/store/apiSlice';
import { useGetTasksByBoardsAndDateQuery, useGetUserBoardsQuery } from '@/app/store/slices/calendarApiSlice';
import { useCurrentUser } from '@/app/hooks/useCurrentUser';
import { useLeadActions } from '@/app/hooks/useLeadActions';
import { useNavAccess } from '@/app/hooks/useNavAccess';
import { QuickAddDialog } from '@/app/components/QuickAdd/QuickAddDialog';
import { ListTitle } from '@/components/layout';
import { Button, IconButton, SegmentedControl, Select } from '@/components/ui';
import { itemsByDay, movePeriod, moveTaskDates, periodTitle, visibleDays, type CalendarItem, type CalendarView } from '@/lib/calendar-view';
import { dealPath } from '@/lib/leads';
import { taskPath } from '@/lib/task-url';
import { dayKey } from '@/lib/today-queue';
import { CalendarAgenda } from './CalendarAgenda';
import { CalendarBar } from './CalendarBar';
import { MonthGrid } from './MonthGrid';
import { WeekGrid } from './WeekGrid';

const VIEWS: Array<{ value: CalendarView; label: string }> = [
     { value: 'week', label: 'Tydzień' },
     { value: 'month', label: 'Miesiąc' },
];

/** Filter values that are not a board id. */
const EVERYTHING = 'all';
const MINE = 'mine';

/** "Kalendarz": tasks with dates and next steps of leads, by week or month; an agenda on phones. */
const Calendar = () => {
     const router = useRouter();
     const params = useSearchParams();
     const { currentUser } = useCurrentUser();
     const { isOwner } = useNavAccess();
     const userId = currentUser?.id ?? '';

     const view: CalendarView = params.get('view') === 'month' ? 'month' : 'week';
     const asked = params.get('d') ? parseISO(params.get('d')!) : null;
     const date = asked && isValid(asked) ? asked : new Date();
     const day = dayKey(date);

     const [filter, setFilter] = useState(EVERYTHING);
     const [picked, setPicked] = useState<CalendarItem | null>(null);
     const [addingOn, setAddingOn] = useState<string | null>(null);

     const days = useMemo(() => visibleDays(view, parseISO(day)), [view, day]);
     const { data: boards = [], isLoading: boardsLoading } = useGetUserBoardsQuery(userId, { skip: !userId });
     const boardIds = useMemo(() => boards.map((b) => b.id), [boards]);
     const { data: tasks, refetch } = useGetTasksByBoardsAndDateQuery({ boardIds, start: dayKey(days[0]), end: dayKey(days[days.length - 1]) }, { skip: boardIds.length === 0, refetchOnMountOrArgChange: true });
     const { data: deals } = useGetCrmDealsQuery(undefined, { skip: !isOwner });
     const { planStep } = useLeadActions();
     const [updateTask] = useUpdateTaskMutation();

     const items = useMemo(() => {
          const shown = (tasks ?? []).filter((t) => filter === EVERYTHING || (filter === MINE ? t.user_id === userId : t.board_id === filter));
          return itemsByDay(shown, filter === EVERYTHING || filter === MINE ? (deals ?? []) : []);
     }, [tasks, deals, filter, userId]);
     // The picked item is looked up again, so the bar shows fresh data and closes when it moves out of view
     const current = picked ? ([...items.values()].flat().find((item) => item.id === picked.id) ?? null) : null;

     /** Shows another view or day; both live in the address. */
     const go = useCallback((next: { view?: CalendarView; date?: Date }) => router.replace(`/calendar?view=${next.view ?? view}&d=${next.date ? dayKey(next.date) : day}`, { scroll: false }), [router, view, day]);

     const open = (item: CalendarItem) => router.push(item.kind === 'lead' ? dealPath(item.deal.id) : taskPath(item.task.board_id ?? '', item.task.id));

     /** Moves an item to another time and offers to put it back. */
     const reschedule = async (item: CalendarItem, at: Date) => {
          if (item.kind === 'lead') return planStep(item.deal, { label: format(at, 'd MMMM, HH:mm', { locale: pl }), at });
          const { task } = item;
          const data = moveTaskDates(task, dayKey(at));
          const previous = { start_date: task.start_date, end_date: task.end_date, due_date: task.due_date };
          const save = async (fields: object) => {
               await updateTask({ taskId: task.id, data: fields, userId }).unwrap();
               refetch();
          };
          try {
               await save(data);
               toast(`Przełożone na ${format(at, 'd MMMM', { locale: pl })}.`, { action: { label: 'Cofnij', onClick: () => save(previous).catch(() => toast.error('Nie udało się cofnąć')) } });
          } catch {
               toast.error('Nie zmieniono terminu. Spróbuj jeszcze raz.');
          }
     };

     const loading = !userId || boardsLoading || (boardIds.length > 0 && !tasks);
     const title = periodTitle(view, date);
     const views = <SegmentedControl<CalendarView> aria-label="Widok kalendarza" value={view} onChange={(next) => go({ view: next })} options={VIEWS} />;
     const add = (
          <Button variant="primary" onClick={() => setAddingOn(day)}>
               Dodaj
          </Button>
     );
     const arrows = (
          <div className="flex items-center gap-1">
               <IconButton aria-label={view === 'week' ? 'Poprzedni tydzień' : 'Poprzedni miesiąc'} icon={<ChevronLeft />} className="max-md:size-11" onClick={() => go({ date: movePeriod(view, date, -1) })} />
               <Button variant="ghost" className="px-3 max-md:h-11" onClick={() => go({ date: new Date() })}>
                    Dziś
               </Button>
               <IconButton aria-label={view === 'week' ? 'Następny tydzień' : 'Następny miesiąc'} icon={<ChevronRight />} className="max-md:size-11" onClick={() => go({ date: movePeriod(view, date, 1) })} />
          </div>
     );
     const projects = (
          <Select aria-label="Co pokazać" value={filter} onChange={(e) => setFilter(e.target.value)} wrapperClassName="w-[180px]">
               <option value={EVERYTHING}>Wszystko</option>
               <option value={MINE}>Tylko moje</option>
               {boards.map((b) => (
                    <option key={b.id} value={b.id}>
                         {b.title}
                    </option>
               ))}
          </Select>
     );

     return (
          <>
               <div className="hidden h-dvh p-3 pl-0 md:flex">
                    <section aria-label="Kalendarz" aria-busy={loading} className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-lg bg-bg-surface">
                         <header className="flex flex-wrap items-center gap-x-4 gap-y-2 px-7 pt-5 pb-4">
                              <h1 className="text-title text-fg">{title}</h1>
                              {arrows}
                              {views}
                              <div className="ml-auto flex items-center gap-2">
                                   {projects}
                                   {add}
                              </div>
                         </header>
                         {view === 'week' ? <WeekGrid days={days} items={items} selectedId={current?.id} onSelect={setPicked} onAdd={setAddingOn} /> : <MonthGrid days={days} month={date.getMonth()} items={items} selectedId={current?.id} onSelect={setPicked} onOpenDay={(d) => go({ view: 'week', date: d })} />}
                         {current && <CalendarBar key={current.id} item={current} onOpen={() => open(current)} onMove={(at) => reschedule(current, at)} onClose={() => setPicked(null)} />}
                    </section>
               </div>
               <div className="min-h-dvh pt-[calc(18px+env(safe-area-inset-top))] pb-[var(--tabbar-space)] md:hidden">
                    <header className="flex flex-col gap-3 px-5 pb-2">
                         <ListTitle aside={add}>Kalendarz</ListTitle>
                         <div className="flex items-center justify-between">
                              <span className="text-[17px] font-semibold text-fg">{title}</span>
                              {arrows}
                         </div>
                         {views}
                    </header>
                    <CalendarAgenda view={view} days={days} date={date} items={items} loading={loading} onPick={(d) => go({ date: d })} onOpen={open} />
               </div>
               {addingOn && <QuickAddDialog open kind="task" initialDay={addingOn} onClose={() => (setAddingOn(null), refetch())} />}
          </>
     );
};

export default Calendar;
