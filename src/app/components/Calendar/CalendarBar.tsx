'use client';

import { useState } from 'react';
import { format } from 'date-fns';
import { pl } from 'date-fns/locale';
import { X } from 'lucide-react';
import { Button, IconButton, Input } from '@/components/ui';
import type { CalendarItem } from '@/lib/calendar-view';

/** Props of {@link CalendarBar}. */
export interface CalendarBarProps {
     item: CalendarItem;
     onOpen: () => void;
     /** Saves a new time; for a task only the day counts. */
     onMove: (at: Date) => void;
     onClose: () => void;
}

/**
 * @param item - Calendar item.
 * @returns When it is and what it is about.
 */
function describe(item: CalendarItem): string {
     if (item.kind === 'lead') return [format(item.at, 'EEEE, d MMMM, H:mm', { locale: pl }), item.deal.next_step || 'Wrócić do klienta'].join('. ');
     const day = format(new Date(`${item.day}T00:00`), 'EEEE, d MMMM', { locale: pl });
     return [day, item.task.board_title, item.task.assignee?.name].filter(Boolean).join(', ');
}

/** Bottom bar with the chosen task or lead: what, when, and the two things to do with it. */
export function CalendarBar({ item, onOpen, onMove, onClose }: CalendarBarProps) {
     const isLead = item.kind === 'lead';
     const [moving, setMoving] = useState(false);
     const [value, setValue] = useState(isLead ? format(item.at, "yyyy-MM-dd'T'HH:mm") : item.day);

     const submit = (event: React.FormEvent) => {
          event.preventDefault();
          if (!value) return;
          onMove(new Date(isLead ? value : `${value}T00:00`));
          setMoving(false);
     };

     return (
          <div role="region" aria-label="Wybrane w kalendarzu" className="flex flex-wrap items-center gap-3 border-t border-border px-7 py-3.5">
               <div className="min-w-[200px] flex-1">
                    <div className="truncate text-[16px] font-semibold text-fg">{item.title}</div>
                    <div className="truncate text-fg-muted first-letter:uppercase">{describe(item)}</div>
               </div>
               {moving ? (
                    <form onSubmit={submit} className="flex items-center gap-2">
                         <Input autoFocus aria-label="Nowy termin" type={isLead ? 'datetime-local' : 'date'} value={value} onChange={(e) => setValue(e.target.value)} className="w-auto" />
                         <Button type="submit" variant="primary" disabled={!value}>
                              Zapisz
                         </Button>
                         <Button variant="ghost" onClick={() => setMoving(false)}>
                              Anuluj
                         </Button>
                    </form>
               ) : (
                    <>
                         <Button onClick={() => setMoving(true)}>Przełóż</Button>
                         <Button variant="primary" onClick={onOpen}>
                              {isLead ? 'Otwórz leada' : 'Otwórz zadanie'}
                         </Button>
                    </>
               )}
               <IconButton aria-label="Zamknij" icon={<X />} onClick={onClose} />
          </div>
     );
}
