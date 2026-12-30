'use client';

import { format, isToday } from 'date-fns';
import { pl } from 'date-fns/locale';
import { ListGroup, ListRow } from '@/components/layout';
import type { CalendarItem, CalendarView } from '@/lib/calendar-view';
import { dayKey } from '@/lib/today-queue';
import { cn } from '@/lib/utils';
import { hourLabel } from './CalendarParts';

/** Props of {@link CalendarAgenda}. */
export interface CalendarAgendaProps {
     view: CalendarView;
     days: Date[];
     /** Chosen day. */
     date: Date;
     items: Map<string, CalendarItem[]>;
     loading: boolean;
     onPick: (day: Date) => void;
     onOpen: (item: CalendarItem) => void;
}

/** Phone calendar: days to tap and a list, from the chosen day to the end of the week; in a month only that day. */
export function CalendarAgenda({ view, days, date, items, loading, onPick, onOpen }: CalendarAgendaProps) {
     const chosen = dayKey(date);
     const listed = days.filter((d) => (view === 'week' ? dayKey(d) >= chosen : dayKey(d) === chosen));
     const groups = listed.map((d) => ({ day: d, list: items.get(dayKey(d)) ?? [] })).filter((g) => g.list.length > 0);

     return (
          <>
               <div role="group" aria-label="Dzień" className="grid grid-cols-7 gap-y-0.5 px-3 pb-2">
                    {days.map((d, index) => {
                         const key = dayKey(d);
                         const on = key === chosen;
                         const busy = (items.get(key)?.length ?? 0) > 0;
                         return (
                              <button
                                   key={key}
                                   type="button"
                                   aria-pressed={on}
                                   aria-label={format(d, 'EEEE, d MMMM', { locale: pl })}
                                   onClick={() => onPick(d)}
                                   className={cn('flex min-h-12 cursor-pointer flex-col items-center justify-center rounded-2xl', view === 'week' && 'h-[68px]', on ? 'bg-fg text-bg-surface' : view === 'month' && d.getMonth() !== date.getMonth() ? 'text-fg-muted' : 'text-fg')}
                              >
                                   {(view === 'week' || index < 7) && <span className="text-small capitalize">{format(d, 'EEEEEE', { locale: pl })}</span>}
                                   <span className={cn('text-[19px] leading-[24px]', isToday(d) ? 'font-bold underline underline-offset-4' : 'font-semibold')}>{d.getDate()}</span>
                                   <span aria-hidden className={cn('mt-0.5 size-1 rounded-full', busy && 'bg-current')} />
                              </button>
                         );
                    })}
               </div>
               {groups.map(({ day, list }) => (
                    <ListGroup key={dayKey(day)} title={isToday(day) ? 'Dziś' : format(day, 'EEEE, d MMMM', { locale: pl }).replace(/^./, (c) => c.toUpperCase())} count={list.length}>
                         {list.map((item) => (
                              <ListRow
                                   key={item.id}
                                   title={item.title}
                                   subtitle={item.kind === 'lead' ? item.deal.next_step || 'Wrócić do klienta' : `${item.task.board_title ?? ''}${item.done ? ', zrobione' : ''}`}
                                   time={item.kind === 'lead' ? hourLabel(item.at) : undefined}
                                   onSelect={() => onOpen(item)}
                              />
                         ))}
                    </ListGroup>
               ))}
               {groups.length === 0 && <p className="px-5 pt-6 text-[16px] text-fg-muted">{loading ? 'Wczytuję' : view === 'week' ? 'Nic nie ma od tego dnia do końca tygodnia.' : 'Nic nie ma tego dnia.'}</p>}
          </>
     );
}
