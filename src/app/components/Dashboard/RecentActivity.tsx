'use client';

import Link from 'next/link';
import { Check, Pencil } from 'lucide-react';
import { formatRelativeDate } from '@/lib/format-date';
import type { DashboardTask } from '@/app/store/endpoints/dashboardEndpoints';
import { DashboardCard } from './DashboardCard';
import { taskPath } from '@/lib/task-url';
import { TaskKey } from '@/components/ui';

export interface RecentActivityProps {
     tasks: DashboardTask[];
     boardTitles: Record<string, string>;
}

/**
 * Most recently changed tasks across the user's projects.
 *
 * @param props - {@link RecentActivityProps}.
 * @returns The activity card.
 */
export function RecentActivity({ tasks, boardTitles }: RecentActivityProps) {
     if (tasks.length === 0) return null;
     return (
          <DashboardCard title="Ostatnia aktywność">
               <ol className="flex flex-col py-1">
                    {tasks.map((task) => {
                         const Icon = task.completed ? Check : Pencil;
                         return (
                              <li key={task.id}>
                                   <Link href={taskPath(task.board_id, task.key || task.id)} className="flex items-start gap-2.5 px-4 py-2 hover:bg-bg-hover">
                                        <Icon className="mt-0.5 size-3.5 shrink-0 text-fg-subtle" strokeWidth={1.75} />
                                        <span className="flex min-w-0 flex-1 flex-col">
                                             <span className="truncate text-small text-fg">{task.title || 'Bez tytułu'}</span>
                                             <span className="truncate text-caption text-fg-subtle">
                                                  {task.key && <TaskKey className="mr-1.5">{task.key}</TaskKey>}
                                                  {task.completed ? 'Ukończone' : 'Zmienione'} · {boardTitles[task.board_id] ?? 'Projekt'}
                                             </span>
                                        </span>
                                        {task.updated_at && <span className="shrink-0 text-caption text-fg-subtle">{formatRelativeDate(task.updated_at)}</span>}
                                   </Link>
                              </li>
                         );
                    })}
               </ol>
          </DashboardCard>
     );
}
