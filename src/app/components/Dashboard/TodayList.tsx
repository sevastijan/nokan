'use client';

import Link from 'next/link';
import { CalendarClock, Check, Sun } from 'lucide-react';
import { Badge, EmptyState, PriorityIcon } from '@/components/ui';
import { cn } from '@/lib/utils';
import { formatRelativeDate, getDueState } from '@/lib/format-date';
import type { UserTask } from '@/app/store/endpoints/taskEndpoints';
import { DashboardCard } from './DashboardCard';
import { taskPath } from '@/lib/task-url';

export interface TodayListProps {
     tasks: UserTask[];
     /** Number of all open tasks assigned to the user, shown as the link label. */
     openCount: number;
     onToggleComplete: (taskId: string, completed: boolean) => void;
     onShowAll: () => void;
}

/**
 * "Twoje na dziś": the user's open tasks due today or overdue, topped up with the nearest ones.
 *
 * @param props - {@link TodayListProps}.
 * @returns The today card.
 */
export function TodayList({ tasks, openCount, onToggleComplete, onShowAll }: TodayListProps) {
     return (
          <DashboardCard
               title="Twoje na dziś"
               count={tasks.length}
               action={
                    openCount > 0 ? (
                         <button type="button" onClick={onShowAll} className="text-small text-fg-muted hover:text-fg">
                              Wszystkie ({openCount})
                         </button>
                    ) : undefined
               }
          >
               {tasks.length === 0 ? (
                    <EmptyState icon={<Sun />} title="Czysto na dziś" description="Nie masz zadań z terminem na dziś ani zaległych." className="py-8" />
               ) : (
                    <ul className="flex flex-col py-1">
                         {tasks.map((task) => {
                              const due = task.due_date ? getDueState(task.due_date) : null;
                              return (
                                   <li key={task.id} className="flex items-center gap-3 px-4 py-2 hover:bg-bg-hover">
                                        <button
                                             type="button"
                                             aria-label={task.completed ? 'Oznacz jako niezrobione' : 'Oznacz jako zrobione'}
                                             aria-pressed={task.completed}
                                             onClick={() => onToggleComplete(task.id, !task.completed)}
                                             className={cn(
                                                  'inline-grid size-4 shrink-0 place-items-center rounded-sm border transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                                                  task.completed ? 'border-accent bg-accent text-accent-fg' : 'border-border-control text-transparent hover:text-fg-subtle',
                                             )}
                                        >
                                             <Check className="size-3" strokeWidth={3} />
                                        </button>
                                        <Link href={taskPath(task.board_id, task.key || task.id)} className="flex min-w-0 flex-1 flex-col">
                                             <span className={cn('truncate text-body', task.completed ? 'text-fg-subtle line-through' : 'text-fg')}>{task.title || 'Bez tytułu'}</span>
                                             <span className="truncate text-caption text-fg-subtle">{task.board_title}</span>
                                        </Link>
                                        <PriorityIcon level={task.priority_info?.label?.toLowerCase()} />
                                        {task.due_date && (
                                             <Badge tone={due === 'overdue' ? 'danger' : due === 'soon' ? 'warning' : 'neutral'} icon={<CalendarClock />}>
                                                  {formatRelativeDate(task.due_date)}
                                             </Badge>
                                        )}
                                   </li>
                              );
                         })}
                    </ul>
               )}
          </DashboardCard>
     );
}
