import { cn } from '@/lib/utils';
import type { CalendarItem } from '@/lib/calendar-view';

/** Number of a day; today sits in an ink circle. */
export function DayNumber({ date, today, quiet = false }: { date: Date; today: boolean; quiet?: boolean }) {
     return <span className={cn('grid size-[30px] place-items-center rounded-full', today ? 'bg-fg font-semibold text-bg-surface' : quiet ? 'text-fg-muted' : 'text-fg')}>{date.getDate()}</span>;
}

/** Props of {@link ItemChip}. */
export interface ItemChipProps {
     item: CalendarItem;
     selected: boolean;
     onSelect: (item: CalendarItem) => void;
     /** Without a background, for the month grid. */
     plain?: boolean;
}

/** One line of a day: a task, or a lead with its hour. */
export function ItemChip({ item, selected, onSelect, plain = false }: ItemChipProps) {
     return (
          <button
               type="button"
               title={item.title}
               aria-pressed={selected}
               onClick={() => onSelect(item)}
               className={cn(
                    'block w-full cursor-pointer truncate rounded-sm px-2 py-[3px] text-left text-small',
                    selected ? 'bg-fg text-bg-surface' : cn(plain ? 'hover:bg-bg-hover' : 'hover:bg-bg-active', !plain && 'bg-bg-hover', item.done ? 'text-fg-muted line-through' : 'text-fg'),
               )}
          >
               {item.kind === 'lead' && <span className="mr-1 tabular-nums">{hourLabel(item.at)}</span>}
               {item.title}
          </button>
     );
}

/**
 * @param at - Moment.
 * @returns For example "9:30".
 */
export function hourLabel(at: Date): string {
     return `${at.getHours()}:${String(at.getMinutes()).padStart(2, '0')}`;
}
