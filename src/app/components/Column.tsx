'use client';

import React, { useState, useRef, useCallback, Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { Droppable, Draggable, type DraggableProvidedDragHandleProps } from '@hello-pangea/dnd';
import { MoreHorizontal, Plus } from 'lucide-react';
import { GrowingInput, IconButton } from '@/components/ui';
import ConfirmDialog from './SingleTaskView/ConfirmDialog';
import type { BoardPart } from '@/lib/board-view';
import type { Column as ColumnType, Priority } from '@/app/types/globalTypes';
import { cn } from '@/lib/utils';
import Task from './Task';

/** Cards of a column drawn before "Pokaż wszystkie". */
const VISIBLE_LIMIT = 40;

/** Props of {@link Column}. */
interface ColumnProps {
     column: ColumnType;
     /** Cards of the column split by who has the next move, in display order. */
     parts: BoardPart[];
     currentUserId?: string;
     onUpdateColumnTitle: (columnId: string, newTitle: string) => void;
     onRemoveColumn: (columnId: string) => void;
     onRemoveTask: (columnId: string, taskId: string) => void;
     onOpenTaskDetail: (taskId: string) => void;
     onOpenAddTask: (columnId: string) => void;
     priorities?: Priority[];
     dragHandleProps?: DraggableProvidedDragHandleProps;
     onRegisterScrollRef?: (columnId: string, el: HTMLDivElement | null) => void;
     onFilterByAssignee?: (assigneeId: string) => void;
     activeFilterAssigneeId?: string | null;
}

/** A column of the board: its name, the number of cards and the cards in titled parts. */
const Column = ({ column, parts, currentUserId, onUpdateColumnTitle, onRemoveColumn, onRemoveTask, onOpenTaskDetail, onOpenAddTask, priorities = [], dragHandleProps, onRegisterScrollRef, onFilterByAssignee, activeFilterAssigneeId }: ColumnProps) => {
     const { t } = useTranslation();
     const titleRef = useRef<HTMLInputElement>(null);
     const [showAll, setShowAll] = useState(false);
     const [title, setTitle] = useState(column.title);
     const [confirmRemove, setConfirmRemove] = useState(false);
     const count = parts.reduce((sum, part) => sum + part.tasks.length, 0);

     // A name changed elsewhere replaces the one on the screen
     const [knownTitle, setKnownTitle] = useState(column.title);
     if (knownTitle !== column.title) {
          setKnownTitle(column.title);
          setTitle(column.title);
     }

     const saveTitle = useCallback(() => {
          const next = title.trim();
          if (next && next !== column.title) onUpdateColumnTitle(column.id, next);
          else setTitle(column.title);
     }, [title, column.id, column.title, onUpdateColumnTitle]);

     let index = 0;
     return (
          <section aria-label={column.title} className={cn('flex max-h-full min-h-0 flex-1 flex-col md:rounded-2xl md:bg-bg-lane', !count && 'md:bg-bg-lane/60')}>
               <header className="group/header flex shrink-0 items-center gap-1 px-3.5 pt-2.5 pb-1.5 max-md:hidden" {...dragHandleProps} aria-label={`${column.title}, ${t('column.dragColumn', 'przeciągnij, żeby zmienić kolejność')}`}>
                    <GrowingInput
                         ref={titleRef}
                         value={title}
                         title={title}
                         onChange={(event) => setTitle(event.target.value)}
                         onBlur={saveTitle}
                         onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
                         aria-label={t('column.columnTitle')}
                         wrapperClassName="shrink text-body font-semibold text-fg"
                         className="rounded-md focus:bg-bg-surface"
                    />
                    <span className="flex-1" />
                    <span className="flex w-0 items-center overflow-hidden opacity-0 transition-opacity group-hover/header:w-auto focus-within:w-auto has-[[data-open]]:w-auto group-hover/header:opacity-100 focus-within:opacity-100 has-[[data-open]]:opacity-100">
                         <IconButton aria-label={t('column.addTask')} size="sm" className="size-7" icon={<Plus />} onClick={() => onOpenAddTask(column.id)} />
                         <Menu as="div" className="relative">
                              <MenuButton aria-label={`Kolumna ${column.title}`} className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full text-fg-muted hover:bg-bg-chrome-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-accent">
                                   <MoreHorizontal className="size-4" strokeWidth={1.75} />
                              </MenuButton>
                              <MenuItems anchor="bottom end" className="z-50 mt-1 min-w-44 rounded-xl bg-bg-raised p-1 shadow-overlay focus:outline-none">
                                   <MenuItem>
                                        <button type="button" onClick={() => setTimeout(() => titleRef.current?.select())} className="block w-full cursor-pointer rounded-lg px-3 py-1.5 text-left text-fg data-[focus]:bg-bg-hover">
                                             Zmień nazwę
                                        </button>
                                   </MenuItem>
                                   <MenuItem>
                                        <button type="button" onClick={() => setConfirmRemove(true)} className="block w-full cursor-pointer rounded-lg px-3 py-1.5 text-left text-danger data-[focus]:bg-bg-hover">
                                             Usuń kolumnę
                                        </button>
                                   </MenuItem>
                              </MenuItems>
                         </Menu>
                    </span>
                    <span className="shrink-0 pl-1 text-right text-small text-fg-muted tabular-nums">{count}</span>
               </header>

               <Droppable droppableId={column.id} type="TASK">
                    {(provided, snapshot) => (
                         <div
                              ref={(el) => {
                                   provided.innerRef(el);
                                   onRegisterScrollRef?.(column.id, el);
                              }}
                              {...provided.droppableProps}
                              className={cn('relative min-h-16 flex-1 overflow-y-auto rounded-2xl pt-1 pb-[var(--tabbar-space)] transition-colors scrollbar-none md:px-2 md:pb-2', snapshot.isDraggingOver && 'bg-bg-chrome-hover')}
                              style={{ overflowAnchor: 'none' }}
                         >
                              {parts.map((part, partIndex) => (
                                   <Fragment key={part.id}>
                                        {part.title && (parts.length > 1 || part.id === 'waiting') && index < (showAll ? count : VISIBLE_LIMIT) && (
                                             <h3 className={cn('flex items-center gap-2 px-1.5 pb-1.5 text-small font-medium text-fg-muted', partIndex > 0 && 'pt-3')}>
                                                  {part.id === 'waiting' && <span aria-hidden className="size-2 rounded-full bg-accent" />}
                                                  {part.title}
                                             </h3>
                                        )}
                                        {part.tasks.map((task) => {
                                             const position = index++;
                                             if (!showAll && position >= VISIBLE_LIMIT) return null;
                                             return (
                                                  <Draggable key={task.id} draggableId={task.id} index={position} disableInteractiveElementBlocking>
                                                       {(drag, dragSnapshot) => (
                                                            <div ref={drag.innerRef} {...drag.draggableProps} {...drag.dragHandleProps} role={undefined} tabIndex={-1} className="pb-1.5">
                                                                 <div className={dragSnapshot.isDragging ? 'rounded-xl shadow-drag' : undefined}>
                                                                      <Task
                                                                           task={task}
                                                                           columnId={column.id}
                                                                           currentUserId={currentUserId}
                                                                           onRemoveTask={onRemoveTask}
                                                                           onOpenTaskDetail={onOpenTaskDetail}
                                                                           priorities={priorities}
                                                                           onFilterByAssignee={onFilterByAssignee}
                                                                           activeFilterAssigneeId={activeFilterAssigneeId}
                                                                      />
                                                                 </div>
                                                            </div>
                                                       )}
                                                  </Draggable>
                                             );
                                        })}
                                   </Fragment>
                              ))}
                              {provided.placeholder}
                              {count === 0 && !snapshot.isDraggingOver && <p className="px-1.5 py-1 text-small text-fg-muted md:sr-only">Nic tu nie ma.</p>}
                              {!showAll && count > VISIBLE_LIMIT && (
                                   <button type="button" onClick={() => setShowAll(true)} className="h-9 cursor-pointer px-1 text-small text-fg-muted underline underline-offset-[3px] hover:text-fg max-md:h-11">
                                        Pokaż wszystkie {count}
                                   </button>
                              )}
                         </div>
                    )}
               </Droppable>
               <ConfirmDialog
                    isOpen={confirmRemove}
                    title={`Usunąć kolumnę „${column.title}”?`}
                    message={column.tasks.length ? 'Kolumna i jej zadania znikną z tablicy. Tego nie można cofnąć.' : 'Kolumna jest pusta.'}
                    confirmText="Usuń kolumnę"
                    type="danger"
                    onCancel={() => setConfirmRemove(false)}
                    onConfirm={() => {
                         setConfirmRemove(false);
                         onRemoveColumn(column.id);
                    }}
               />
          </section>
     );
};

export default React.memo(Column);
