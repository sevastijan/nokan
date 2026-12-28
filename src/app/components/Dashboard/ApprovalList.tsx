'use client';

import Link from 'next/link';
import { Bot, Check, ExternalLink, Undo2 } from 'lucide-react';
import { Badge, Button, EmptyState, TaskKey } from '@/components/ui';
import { formatRelativeDate } from '@/lib/format-date';
import type { DashboardTask } from '@/app/store/endpoints/dashboardEndpoints';
import { DashboardCard } from './DashboardCard';
import { taskPath } from '@/lib/task-url';

/** Number of rows the card shows; the heading counts every waiting task. */
const VISIBLE_TASKS = 8;

export interface ApprovalListProps {
     /** Every task waiting for approval; the card lists the first {@link VISIBLE_TASKS}. */
     tasks: DashboardTask[];
     /** Board titles by board id. */
     boardTitles: Record<string, string>;
     /** Id of the task whose action is running. */
     busyTaskId?: string | null;
     onApprove: (task: DashboardTask) => void;
     onReject: (task: DashboardTask) => void;
}

/**
 * "Czeka na Twoją akceptację": tasks in review columns and agent results to approve.
 * The heading shows the full count, the list its first rows.
 *
 * @param props - {@link ApprovalListProps}.
 * @returns The approval card.
 */
export function ApprovalList({ tasks, boardTitles, busyTaskId, onApprove, onReject }: ApprovalListProps) {
     return (
          <DashboardCard title="Czeka na Twoją akceptację" count={tasks.length}>
               {tasks.length === 0 ? (
                    <EmptyState icon={<Check />} title="Nic nie czeka" description="Zadania z kolumn akceptacji i wyniki agentów pojawią się tutaj." className="py-8" />
               ) : (
                    <ul className="divide-y divide-border-subtle">
                         {tasks.slice(0, VISIBLE_TASKS).map((task) => {
                              const busy = busyTaskId === task.id;
                              return (
                                   <li key={task.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-3">
                                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                                             <Link href={taskPath(task.board_id, task.key || task.id)} className="truncate text-body text-fg hover:underline">
                                                  {task.title || 'Bez tytułu'}
                                             </Link>
                                             <div className="flex min-w-0 items-center gap-2 text-caption text-fg-subtle">
                                                  {task.key && (
                                                       <Link href={taskPath(task.board_id, task.key)} className="shrink-0 hover:underline" title="Krótki link do zadania">
                                                            <TaskKey>{task.key}</TaskKey>
                                                       </Link>
                                                  )}
                                                  <span className="truncate">{boardTitles[task.board_id] ?? 'Projekt'}</span>
                                                  {task.updated_at && <span className="shrink-0">· {formatRelativeDate(task.updated_at)}</span>}
                                                  {task.agent_autonomy && (
                                                       <Badge tone="info" icon={<Bot />}>
                                                            Agent
                                                       </Badge>
                                                  )}
                                                  {task.agent_output_url && (
                                                       <a href={task.agent_output_url} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center gap-1 text-accent-text hover:underline">
                                                            <ExternalLink className="size-3" strokeWidth={1.75} />
                                                            Wynik
                                                       </a>
                                                  )}
                                             </div>
                                        </div>
                                        <div className="flex shrink-0 gap-2">
                                             <Button size="sm" variant="ghost" leadingIcon={<Undo2 />} disabled={busy} onClick={() => onReject(task)}>
                                                  Odrzuć
                                             </Button>
                                             <Button size="sm" leadingIcon={<Check />} disabled={busy} onClick={() => onApprove(task)}>
                                                  Akceptuj
                                             </Button>
                                        </div>
                                   </li>
                              );
                         })}
                    </ul>
               )}
          </DashboardCard>
     );
}
