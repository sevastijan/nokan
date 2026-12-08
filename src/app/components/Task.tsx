'use client';

import React, { useState, useRef, useEffect, useCallback, useMemo, useLayoutEffect, KeyboardEvent, MouseEvent } from 'react';
import { CalendarClock, CornerDownRight, MessageSquare, MoreHorizontal, Pencil, Repeat, Trash2 } from 'lucide-react';
import { Task as TaskType } from '@/app/types/globalTypes';
import { Avatar, AvatarEmpty, Badge, PriorityIcon, TaskKey } from '@/components/ui';
import { cn } from '@/lib/utils';
import { formatRelativeDate, getDueState } from '@/lib/format-date';
import { useOutsideClick } from '@/app/hooks/useOutsideClick';

interface TaskProps {
     task: TaskType;
     columnId: string;
     onRemoveTask: (columnId: string, taskId: string) => void;
     onOpenTaskDetail: (taskId: string) => void;
     priorities?: Array<{ id: string; label: string; color: string }>;
     taskIndex: number;
     onFilterByAssignee?: (assigneeId: string) => void;
     activeFilterAssigneeId?: string | null;
}

const TYPE_LABELS: Record<string, string> = { task: 'Zadanie', story: 'Story', bug: 'Błąd', subtask: 'Podzadanie' };

const Task = ({ task, columnId, onRemoveTask, onOpenTaskDetail, priorities = [], onFilterByAssignee, activeFilterAssigneeId }: TaskProps) => {
     const [menuOpen, setMenuOpen] = useState(false);
     const [focusedIndex, setFocusedIndex] = useState(0);
     const [isHovered, setIsHovered] = useState(false);

     const triggerRef = useRef<HTMLButtonElement>(null);
     const menuRef = useRef<HTMLDivElement>(null);
     const [menuPos, setMenuPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

     /** Priority level for the bar glyph; normal or unknown priority renders nothing. */
     const priorityLevel = useMemo(() => {
          if (!task.priority) return null;
          const custom = priorities.find((p) => p.id === task.priority);
          return (custom?.label ?? task.priority).toLowerCase();
     }, [task.priority, priorities]);

     const assignees = task.collaborators || [];
     const hasAssignees = assignees.length > 0;
     const isStory = task.type === 'story';
     const isBug = task.type === 'bug';
     const isSubtask = Boolean(task.parent_id);
     const isCompleted = task.completed === true;
     const isFilteredByAnyAssignee = assignees.some((a) => a.id === activeFilterAssigneeId);

     const openMenu = useCallback(() => {
          setMenuOpen(true);
          setFocusedIndex(0);
     }, []);

     const closeMenu = useCallback(() => {
          setMenuOpen(false);
          setFocusedIndex(0);
     }, []);

     const menuItems = useMemo(
          () => [
               {
                    label: 'Edytuj',
                    icon: Pencil,
                    action: () => {
                         onOpenTaskDetail(task.id);
                         closeMenu();
                    },
               },
               {
                    label: 'Usuń',
                    icon: Trash2,
                    destructive: true,
                    action: () => {
                         closeMenu();
                         setTimeout(() => onRemoveTask(columnId, task.id), 150);
                    },
               },
          ],
          [closeMenu, columnId, onOpenTaskDetail, onRemoveTask, task.id],
     );

     const handleTriggerClick = (e: MouseEvent<HTMLButtonElement>) => {
          e.stopPropagation();
          setMenuOpen((prev) => !prev);
     };

     const handleTriggerKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
          if (['Enter', ' ', 'ArrowDown'].includes(e.key)) {
               e.preventDefault();
               openMenu();
          }
     };

     const handleMenuKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
          if (e.key === 'ArrowDown') {
               e.preventDefault();
               setFocusedIndex((prev) => (prev + 1) % menuItems.length);
          } else if (e.key === 'ArrowUp') {
               e.preventDefault();
               setFocusedIndex((prev) => (prev - 1 + menuItems.length) % menuItems.length);
          } else if (e.key === 'Escape') {
               e.preventDefault();
               closeMenu();
          } else if (e.key === 'Enter' || e.key === ' ') {
               e.preventDefault();
               menuItems[focusedIndex].action();
          }
     };

     useLayoutEffect(() => {
          if (menuOpen && triggerRef.current) {
               const rect = triggerRef.current.getBoundingClientRect();
               setMenuPos({
                    top: rect.bottom + 4,
                    left: rect.right - 144, // min-w-36 = 144px, align right edge
               });
          }
     }, [menuOpen]);

     useEffect(() => {
          if (menuOpen) menuRef.current?.focus();
     }, [menuOpen]);

     useEffect(() => {
          if (!menuOpen) return;
          const buttons = menuRef.current?.querySelectorAll("button[role='menuitem']");
          (buttons?.[focusedIndex] as HTMLElement | undefined)?.focus();
     }, [focusedIndex, menuOpen]);

     useOutsideClick([menuRef, triggerRef], closeMenu);

     const handleCardClick = () => {
          if (!menuOpen) onOpenTaskDetail(task.id);
     };

     const hasTitle = Boolean(task.title?.trim());
     const dueValue = task.end_date || task.due_date || null;
     const dueState = dueValue ? getDueState(dueValue) : null;
     const commentCount = task.comment_count ?? 0;

     return (
          <div
               onClick={handleCardClick}
               onMouseEnter={() => setIsHovered(true)}
               onMouseLeave={() => setIsHovered(false)}
               className={cn(
                    'group relative flex cursor-pointer flex-col gap-2 rounded-lg border bg-bg-raised p-3 shadow-card transition-colors',
                    isSubtask ? 'border-dashed border-border hover:border-border-control' : 'border-border hover:border-border-control',
               )}
          >
               <button
                    ref={triggerRef}
                    onClick={handleTriggerClick}
                    onKeyDown={handleTriggerKeyDown}
                    aria-label="Opcje zadania"
                    aria-haspopup="true"
                    aria-expanded={menuOpen}
                    className={cn(
                         'absolute top-2 right-2 z-10 inline-flex size-6 items-center justify-center rounded-md text-fg-subtle transition-opacity',
                         'hover:bg-bg-hover hover:text-fg focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-accent',
                         isHovered || menuOpen ? 'opacity-100' : 'opacity-0',
                    )}
               >
                    <MoreHorizontal className="size-4" strokeWidth={1.75} />
               </button>

               <p className={cn('line-clamp-3 pr-6 text-body', isCompleted ? 'text-fg-subtle line-through' : 'text-fg')}>
                    {task.is_recurring && <Repeat aria-label="Cykliczne" className="mr-1 inline size-3.5 align-[-2px] text-fg-subtle" strokeWidth={1.75} />}
                    {hasTitle ? task.title : <span className="text-fg-subtle italic">Bez tytułu</span>}
               </p>

               <div className="flex min-h-5 items-center gap-2 text-caption text-fg-subtle [&_svg]:size-3.5">
                    {task.key && <TaskKey>{task.key}</TaskKey>}
                    {isSubtask && (
                         <Badge icon={<CornerDownRight />}>{TYPE_LABELS.subtask}</Badge>
                    )}
                    {!isSubtask && isBug && <Badge tone="danger">{TYPE_LABELS.bug}</Badge>}
                    {!isSubtask && isStory && <Badge tone="info">{TYPE_LABELS.story}</Badge>}
                    <PriorityIcon level={priorityLevel} />
                    {dueValue && dueState && (
                         <Badge tone={dueState === 'overdue' ? 'danger' : dueState === 'soon' ? 'warning' : 'neutral'} icon={<CalendarClock />}>
                              {formatRelativeDate(dueValue)}
                         </Badge>
                    )}
                    {commentCount > 0 && (
                         <span className="inline-flex items-center gap-1" aria-label={`${commentCount} komentarzy`}>
                              <MessageSquare strokeWidth={1.75} />
                              {commentCount}
                         </span>
                    )}
                    <span className="flex-1" />
                    {hasAssignees ? (
                         <span className="inline-flex items-center [&>*+*]:-ml-1.5">
                              {assignees.slice(0, 3).map((assignee) => {
                                   const name = assignee.custom_name || assignee.name || assignee.email || 'Użytkownik';
                                   return (
                                        <button
                                             key={assignee.id}
                                             type="button"
                                             onClick={(e) => {
                                                  e.stopPropagation();
                                                  onFilterByAssignee?.(assignee.id);
                                             }}
                                             title={`Filtruj: ${name}`}
                                             className="rounded-full focus-visible:outline-2 focus-visible:outline-accent"
                                        >
                                             <Avatar
                                                  name={name}
                                                  src={assignee.custom_image || assignee.image}
                                                  className={assignee.id === activeFilterAssigneeId ? 'ring-accent' : undefined}
                                             />
                                        </button>
                                   );
                              })}
                              {assignees.length > 3 && (
                                   <button
                                        type="button"
                                        onClick={(e) => {
                                             e.stopPropagation();
                                             if (assignees[0]) onFilterByAssignee?.(assignees[0].id);
                                        }}
                                        title="Filtruj przypisanych"
                                        className={cn(
                                             'inline-grid size-6 place-items-center rounded-full bg-bg-active text-caption font-semibold text-fg-muted ring-2 ring-bg-raised',
                                             isFilteredByAnyAssignee && 'ring-accent',
                                        )}
                                   >
                                        +{assignees.length - 3}
                                   </button>
                              )}
                         </span>
                    ) : (
                         <button
                              type="button"
                              onClick={(e) => {
                                   e.stopPropagation();
                                   onOpenTaskDetail(task.id);
                              }}
                              aria-label="Przypisz osobę"
                              className="rounded-full opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-accent"
                         >
                              <AvatarEmpty label="Przypisz osobę" />
                         </button>
                    )}
               </div>

               {menuOpen && (
                    <>
                         <div className="fixed inset-0 z-40" onClick={(e) => { e.stopPropagation(); closeMenu(); }} />
                         <div
                              ref={menuRef}
                              role="menu"
                              tabIndex={-1}
                              onKeyDown={handleMenuKeyDown}
                              className="fixed z-50 min-w-36 overflow-hidden rounded-lg bg-bg-raised py-1 shadow-overlay"
                              style={{ top: menuPos.top, left: menuPos.left }}
                         >
                              {menuItems.map((item, idx) => {
                                   const Icon = item.icon;
                                   return (
                                        <button
                                             key={idx}
                                             role="menuitem"
                                             tabIndex={-1}
                                             onClick={(e) => {
                                                  e.stopPropagation();
                                                  item.action();
                                             }}
                                             className={cn(
                                                  'flex w-full items-center gap-2 px-3 py-1.5 text-left text-body transition-colors hover:bg-bg-hover focus:bg-bg-hover focus:outline-none',
                                                  item.destructive ? 'text-danger' : 'text-fg',
                                             )}
                                        >
                                             <Icon className="size-4" strokeWidth={1.75} />
                                             {item.label}
                                        </button>
                                   );
                              })}
                         </div>
                    </>
               )}
          </div>
     );
};

export default React.memo(Task);
