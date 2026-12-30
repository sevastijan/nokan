'use client';

import { format, isToday } from 'date-fns';
import { pl } from 'date-fns/locale';
import type { CalendarItem } from '@/lib/calendar-view';
import { dayKey } from '@/lib/today-queue';
import { DayNumber, ItemChip } from './CalendarParts';

/** Lines shown on a day; the rest is one tap away in the week. */
const ITEM_LIMIT = 3;

/** Props of {@link MonthGrid}. */
export interface MonthGridProps {
     days: Date[];
     /** Month in focus (0-11); days of other months are quiet. */
     month: number;
     items: Map<string, CalendarItem[]>;
     selectedId?: string;
     onSelect: (item: CalendarItem) => void;
     /** Shows the week of a day. */
     onOpenDay: (day: Date) => void;
}

/** Month: up to three lines a day, in whole weeks. */
export function MonthGrid({ days, month, items, selectedId, onSelect, onOpenDay }: MonthGridProps) {
     return (
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-7 pb-5">
               <div className="grid grid-cols-7 pb-2 font-semibold text-fg">
                    {days.slice(0, 7).map((d) => (
                         <span key={dayKey(d)} className="px-2 capitalize">
                              {format(d, 'EEEEEE', { locale: pl })}
                         </span>
                    ))}
               </div>
               <div className="grid flex-1 auto-rows-[minmax(124px,1fr)] grid-cols-7">
                    {days.map((d) => {
                         const list = items.get(dayKey(d)) ?? [];
                         const visible = list.length > ITEM_LIMIT ? list.slice(0, ITEM_LIMIT - 1) : list;
                         return (
                              <div key={dayKey(d)} className="flex min-w-0 flex-col gap-0.5 border-t border-border pt-1.5 pr-2 pb-1.5">
                                   <button type="button" onClick={() => onOpenDay(d)} aria-label={`Pokaż tydzień: ${format(d, 'd MMMM', { locale: pl })}`} className="w-fit cursor-pointer rounded-full hover:bg-bg-hover">
                                        <DayNumber date={d} today={isToday(d)} quiet={d.getMonth() !== month} />
                                   </button>
                                   {visible.map((item) => (
                                        <ItemChip key={item.id} item={item} plain selected={item.id === selectedId} onSelect={onSelect} />
                                   ))}
                                   {list.length > visible.length && (
                                        <button type="button" onClick={() => onOpenDay(d)} className="cursor-pointer truncate rounded-sm px-2 py-[3px] text-left text-small text-fg-muted hover:bg-bg-hover">
                                             Jeszcze {list.length - visible.length}
                                        </button>
                                   )}
                              </div>
                         );
                    })}
               </div>
          </div>
     );
}
