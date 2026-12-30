'use client';

import { useMemo } from 'react';
import type { Column } from '@/app/types/globalTypes';
import { taskDue } from '@/lib/board-view';
import { cn } from '@/lib/utils';

/** Props of {@link ListView}. */
interface ListViewProps {
     columns: Column[];
     /** Cards waiting for the signed-in person; they come first. */
     waiting: ReadonlySet<string>;
     onOpenTaskDetail: (taskId: string) => void;
}

/** The board as one list: what waits for the user first, then column by column. */
const ListView = ({ columns, waiting, onOpenTaskDetail }: ListViewProps) => {
     const rows = useMemo(() => {
          const all = columns.flatMap((column) => column.tasks.map((task) => ({ task, column: column.title })));
          return [...all.filter((row) => waiting.has(row.task.id)), ...all.filter((row) => !waiting.has(row.task.id))];
     }, [columns, waiting]);

     if (rows.length === 0) return <p className="p-8 text-center text-fg-muted">Żadne zadanie nie pasuje.</p>;

     return (
          <ul>
               {rows.map(({ task, column }) => {
                    const due = taskDue(task);
                    return (
                         <li key={task.id} className="border-b border-border last:border-b-0">
                              <button
                                   type="button"
                                   onClick={() => onOpenTaskDetail(task.id)}
                                   className="grid min-h-12 w-full cursor-pointer grid-cols-[8px_64px_minmax(0,1fr)_minmax(0,140px)_84px] items-center gap-3 rounded-md py-1.5 text-left text-fg hover:bg-bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2"
                              >
                                   <span aria-hidden className={cn('size-2 rounded-full', waiting.has(task.id) && 'bg-accent')} />
                                   <span className="text-fg-muted tabular-nums">{task.key}</span>
                                   <span className={cn('truncate font-medium', task.completed && 'text-fg-muted')}>{task.title?.trim() || 'Bez tytułu'}</span>
                                   <span className="truncate text-fg-muted">{column}</span>
                                   <span className={cn('text-right tabular-nums', due?.late ? 'text-warning' : 'text-fg-muted')}>{due?.label}</span>
                              </button>
                         </li>
                    );
               })}
          </ul>
     );
};

export default ListView;
