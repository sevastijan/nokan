'use client';

import React from 'react';
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { MoreHorizontal, Repeat } from 'lucide-react';
import type { Task as TaskType } from '@/app/types/globalTypes';
import { Avatar } from '@/components/ui';
import { formatHours, taskDue } from '@/lib/board-view';
import { cn } from '@/lib/utils';

/** Props of {@link Task}. */
interface TaskProps {
     task: TaskType;
     columnId: string;
     /** Removes the card; without it the card has no menu. */
     onRemoveTask?: (columnId: string, taskId: string) => void;
     onOpenTaskDetail: (taskId: string) => void;
     priorities?: Array<{ id: string; label: string; color: string }>;
     /** Mint dot: the card waits for the signed-in person. */
     waiting?: boolean;
     /** The card is open beside the board. */
     selected?: boolean;
     /** Signed-in person; their own picture is not drawn. */
     currentUserId?: string;
     onFilterByAssignee?: (assigneeId: string) => void;
     activeFilterAssigneeId?: string | null;
}

/** Types worth naming on a card; a plain task is not one of them. */
const TYPE_LABELS: Record<string, string> = { story: 'story', bug: 'błąd', subtask: 'podzadanie' };
/** Priorities worth naming on a card. */
const URGENT = /^(urgent|pilny|pilne|high|wysoki)$/i;
/** Pictures drawn on a card. */
const MAX_FACES = 3;

/** A card of the board: title, key with the estimate, and the due date. */
const Task = ({ task, columnId, onRemoveTask, onOpenTaskDetail, priorities = [], waiting = false, selected = false, currentUserId, onFilterByAssignee, activeFilterAssigneeId }: TaskProps) => {
     const due = taskDue(task);
     const priority = priorities.find((p) => p.id === task.priority)?.label ?? task.priority ?? '';
     const type = TYPE_LABELS[task.parent_id ? 'subtask' : (task.type ?? 'task')];
     const facts = [task.key, type, formatHours(task.estimate_hours)].filter(Boolean).join(', ');
     const people = (task.collaborators ?? []).filter((person) => person.id !== currentUserId);

     return (
          <div
               data-selected={selected || undefined}
               className={cn(
                    'group relative flex cursor-pointer flex-col gap-1.5 rounded-xl border bg-bg-card px-3 py-2.5 text-left transition-colors has-[>button:focus-visible]:border-border-control',
                    selected ? 'border-fg' : 'border-transparent hover:border-border',
               )}
          >
               {/* The whole card opens the task; the other controls lie above this button */}
               <button type="button" aria-label={task.title?.trim() || 'Bez tytułu'} aria-current={selected || undefined} onClick={() => onOpenTaskDetail(task.id)} className="absolute inset-0 cursor-pointer rounded-xl focus:outline-none" />
               <span className="flex gap-2.5 font-medium text-fg max-md:text-[16px] max-md:leading-[22px]">
                    {waiting && <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-accent" />}
                    <span className={cn('min-w-0 break-words', task.completed && 'text-fg-muted')}>
                         {task.is_recurring && <Repeat aria-label="Cykliczne" className="mr-1.5 inline size-3.5 align-[-2px] text-fg-muted" strokeWidth={1.75} />}
                         {task.title?.trim() || 'Bez tytułu'}
                    </span>
               </span>
               <span className="flex min-h-[18px] items-center gap-2 text-small text-fg-muted">
                    <span className="tabular-nums">{facts}</span>
                    {URGENT.test(priority) && !task.completed && <span className="font-medium text-warning">pilne</span>}
                    <span className="flex-1" />
                    {people.length > 0 && (
                         <span className="relative inline-flex [&>*+*]:-ml-1.5">
                              {people.slice(0, MAX_FACES).map((person) => {
                                   const name = person.custom_name || person.name || person.email || 'Użytkownik';
                                   return (
                                        <button key={person.id} type="button" onClick={() => onFilterByAssignee?.(person.id)} title={`Pokaż tylko: ${name}`} className="cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-accent">
                                             <Avatar name={name} src={person.custom_image || person.image} className={person.id === activeFilterAssigneeId ? 'ring-accent' : undefined} />
                                        </button>
                                   );
                              })}
                         </span>
                    )}
                    {due && <span className={cn('tabular-nums', due.late && 'text-warning')}>{due.label}</span>}
               </span>
               {onRemoveTask && <Menu as="div" className="absolute top-1.5 right-1.5">
                    <MenuButton
                         aria-label="Opcje zadania"
                         className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full bg-bg-card text-fg-muted opacity-0 transition-opacity group-hover:opacity-100 hover:bg-bg-active hover:text-fg focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-accent data-[open]:opacity-100 max-md:hidden"
                    >
                         <MoreHorizontal className="size-4" strokeWidth={1.75} />
                    </MenuButton>
                    <MenuItems anchor="bottom end" className="z-50 mt-1 min-w-36 rounded-xl bg-bg-raised p-1 shadow-overlay focus:outline-none">
                         <MenuItem>
                              <button type="button" onClick={() => onOpenTaskDetail(task.id)} className="block w-full cursor-pointer rounded-lg px-3 py-1.5 text-left text-fg data-[focus]:bg-bg-hover">
                                   Otwórz
                              </button>
                         </MenuItem>
                         <MenuItem>
                              <button type="button" onClick={() => onRemoveTask(columnId, task.id)} className="block w-full cursor-pointer rounded-lg px-3 py-1.5 text-left text-danger data-[focus]:bg-bg-hover">
                                   Usuń
                              </button>
                         </MenuItem>
                    </MenuItems>
               </Menu>}
          </div>
     );
};

export default React.memo(Task);
