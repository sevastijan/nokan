'use client';

import { useMemo, useState } from 'react';
import { format, isToday } from 'date-fns';
import { pl } from 'date-fns/locale';
import { gridHours, placeSteps, type CalendarItem } from '@/lib/calendar-view';
import { dayKey } from '@/lib/today-queue';
import { cn } from '@/lib/utils';
import { DayNumber, ItemChip, hourLabel } from './CalendarParts';

/** Height of one hour. */
const HOUR_PX = 52;

/** Tasks shown under a day before "więcej". */
const TASK_LIMIT = 4;

/** Overlapping steps shown side by side; more would be unreadable. */
const LANE_LIMIT = 2;

/** Columns: hours and seven days. */
const COLUMNS = 'grid grid-cols-[56px_repeat(7,minmax(0,1fr))]';

/** Props of {@link WeekGrid}. */
export interface WeekGridProps {
     days: Date[];
     items: Map<string, CalendarItem[]>;
     selectedId?: string;
     onSelect: (item: CalendarItem) => void;
     /** Adds a task on a day (yyyy-mm-dd). */
     onAdd: (day: string) => void;
}

/** Week: tasks under the day's name, next steps of leads on the hour grid. */
export function WeekGrid({ days, items, selectedId, onSelect, onAdd }: WeekGridProps) {
     const [expanded, setExpanded] = useState(false);
     const steps = useMemo(() => days.map((d) => placeSteps(items.get(dayKey(d)) ?? [])), [days, items]);
     const { from, to } = gridHours(steps.flat());
     const hours = Array.from({ length: to - from }, (_, i) => from + i);
     const height = hours.length * HOUR_PX;

     return (
          <div className="min-h-0 flex-1 overflow-y-auto">
               <div className={cn(COLUMNS, 'sticky top-0 z-10 max-h-[45%] border-b border-border bg-bg-surface')}>
                    <span />
                    {days.map((d) => {
                         const tasks = (items.get(dayKey(d)) ?? []).filter((item) => item.kind === 'task');
                         const visible = expanded ? tasks : tasks.slice(0, TASK_LIMIT);
                         const weekend = d.getDay() === 0 || d.getDay() === 6;
                         return (
                              <div key={dayKey(d)} className="flex min-w-0 flex-col gap-1 px-1 pb-2.5">
                                   <button type="button" onClick={() => onAdd(dayKey(d))} aria-label={`Dodaj zadanie: ${format(d, 'EEEE, d MMMM', { locale: pl })}`} className={cn('flex cursor-pointer items-center gap-1.5 rounded-full pl-1.5 font-semibold hover:bg-bg-hover', weekend ? 'text-fg-muted' : 'text-fg')}>
                                        <span className="capitalize">{format(d, 'EEEEEE', { locale: pl })}</span>
                                        <DayNumber date={d} today={isToday(d)} quiet={weekend} />
                                   </button>
                                   {visible.map((item) => (
                                        <ItemChip key={item.id} item={item} selected={item.id === selectedId} onSelect={onSelect} />
                                   ))}
                                   {tasks.length > TASK_LIMIT && (
                                        <button type="button" onClick={() => setExpanded((v) => !v)} className="cursor-pointer rounded-sm px-2 py-[3px] text-left text-small text-fg-muted hover:bg-bg-hover">
                                             {expanded ? 'Zwiń' : `Jeszcze ${tasks.length - TASK_LIMIT}`}
                                        </button>
                                   )}
                              </div>
                         );
                    })}
               </div>
               <div className={COLUMNS} style={{ height }}>
                    <div className="relative">
                         {hours.slice(1).map((h) => (
                              <span key={h} className="absolute right-3 -translate-y-1/2 text-small text-fg-muted tabular-nums" style={{ top: (h - from) * HOUR_PX }}>
                                   {h}:00
                              </span>
                         ))}
                    </div>
                    {days.map((d, index) => (
                         <div
                              key={dayKey(d)}
                              className={cn('relative border-l border-border', (d.getDay() === 0 || d.getDay() === 6) && 'bg-bg-hover/50')}
                              style={{ backgroundImage: `linear-gradient(var(--color-border) 1px, transparent 1px)`, backgroundSize: `100% ${HOUR_PX}px` }}
                         >
                              {steps[index].map(({ item, start, lane, lanes }) => {
                                   if (lane >= LANE_LIMIT) return null;
                                   const shown = Math.min(lanes, LANE_LIMIT);
                                   const hidden = lane === LANE_LIMIT - 1 ? lanes - LANE_LIMIT : 0;
                                   const selected = item.id === selectedId;
                                   return (
                                        <button
                                             key={item.id}
                                             type="button"
                                             aria-pressed={selected}
                                             title={`${hourLabel(item.at)} ${item.title}`}
                                             onClick={() => onSelect(item)}
                                             className={cn('absolute flex cursor-pointer flex-col overflow-hidden rounded-md px-2 py-1 text-left text-small leading-[16px]', selected ? 'bg-fg text-bg-surface' : 'bg-bg-active text-fg hover:bg-bg-hover')}
                                             style={{ top: (start - from) * HOUR_PX + 2, height: 40, left: `calc(${(lane / shown) * 100}% + 3px)`, width: `calc(${100 / shown}% - 6px)` }}
                                        >
                                             <span className="w-full truncate font-semibold">{item.title}</span>
                                             <span className="tabular-nums">
                                                  {hourLabel(item.at)}
                                                  {hidden > 0 && ` i jeszcze ${hidden}`}
                                             </span>
                                        </button>
                                   );
                              })}
                         </div>
                    ))}
               </div>
          </div>
     );
}
