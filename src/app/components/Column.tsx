'use client';

import React, { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Droppable, Draggable } from '@hello-pangea/dnd';
import AddTaskForm from './TaskColumn/AddTaskForm';
import Task from './Task';
import { GripVertical, Plus, X } from 'lucide-react';
import { Dot, IconButton, type DotColor } from '@/components/ui';

/** Column dot colours offered in the picker, in board order. */
const DOT_COLORS = ['slate', 'blue', 'violet', 'amber', 'mint', 'rose'] as const satisfies readonly DotColor[];
import { Column as ColumnType, Task as TaskType, User, Priority } from '@/app/types/globalTypes';
import type { DraggableProvidedDragHandleProps } from '@hello-pangea/dnd';

interface ColumnProps {
     column: ColumnType;
     colIndex: number;
     onUpdateColumnTitle: (columnId: string, newTitle: string) => void;
     onRemoveColumn: (columnId: string) => void;
     onTaskAdded: (columnId: string, title: string, priority?: string, userId?: string) => Promise<TaskType>;
     onRemoveTask: (columnId: string, taskId: string) => void;
     onOpenTaskDetail: (taskId: string) => void;
     selectedTaskId: string | null;
     currentUser: User;
     onOpenAddTask: (columnId: string) => void;
     priorities?: Priority[];
     onReorderTasks?: (columnId: string, newOrder: TaskType[]) => void;
     dragHandleProps?: DraggableProvidedDragHandleProps;
     onRegisterScrollRef?: (columnId: string, el: HTMLDivElement | null) => void;
     onFilterByAssignee?: (assigneeId: string) => void;
     activeFilterAssigneeId?: string | null;
}

const Column = ({
     column,
     onUpdateColumnTitle,
     onRemoveColumn,
     onTaskAdded,
     onRemoveTask,
     onOpenTaskDetail,
     selectedTaskId,
     currentUser,
     onOpenAddTask,
     priorities = [],
     dragHandleProps,
     onRegisterScrollRef,
     onFilterByAssignee,
     activeFilterAssigneeId,
}: ColumnProps) => {
     const { t } = useTranslation();
     const [isEditingTitle, setIsEditingTitle] = useState(false);
     const [showColorPicker, setShowColorPicker] = useState(false);
     const scrollContainerRef = useRef<HTMLDivElement | null>(null);
     const colorPickerRef = useRef<HTMLDivElement>(null);

     const dotKey = `col-dot-${column.id}`;
     const [customDot, setCustomDot] = useState<DotColor | null>(() => {
          if (typeof window === 'undefined') return null;
          const stored = localStorage.getItem(dotKey);
          return stored && (DOT_COLORS as readonly string[]).includes(stored) ? (stored as DotColor) : null;
     });
     const dotColor = customDot ?? getColumnDotColor(column.title, column.order ?? 0);

     const handleDotChange = useCallback(
          (color: DotColor) => {
               setCustomDot(color);
               localStorage.setItem(dotKey, color);
               setShowColorPicker(false);
          },
          [dotKey],
     );

     useEffect(() => {
          if (!showColorPicker) return;
          const handler = (e: MouseEvent) => {
               if (colorPickerRef.current && !colorPickerRef.current.contains(e.target as Node)) setShowColorPicker(false);
          };
          const timer = setTimeout(() => document.addEventListener('mousedown', handler, true), 0);
          return () => { clearTimeout(timer); document.removeEventListener('mousedown', handler, true); };
     }, [showColorPicker]);

     const handleTitleFocus = useCallback(() => setIsEditingTitle(true), []);

     const handleTitleBlur = useCallback(
          (e: React.FocusEvent<HTMLInputElement>) => {
               setIsEditingTitle(false);
               onUpdateColumnTitle(column.id, e.target.value.trim());
          },
          [column.id, onUpdateColumnTitle],
     );

     const handleTitleKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
          if (e.key === 'Enter') {
               e.currentTarget.blur();
          }
     }, []);

     const handleRemoveClick = useCallback(() => {
          onRemoveColumn(column.id);
     }, [column.id, onRemoveColumn]);

     const localTasks = useMemo(() => {
          const arr = Array.isArray(column.tasks) ? column.tasks : [];
          const filtered = arr.filter((t) => t != null);
          const sorted = [...filtered].sort((a, b) => (a.order || 0) - (b.order || 0));
          const seen = new Set<string>();
          const deduped: TaskType[] = [];
          for (const t of sorted) {
               if (!seen.has(t.id)) {
                    seen.add(t.id);
                    deduped.push(t);
               }
          }
          return deduped;
     }, [column.tasks]);

     return (
          <div className="flex max-h-full flex-col rounded-lg border border-border-subtle bg-bg-surface">
               <div className="group/header flex h-11 shrink-0 items-center gap-2 pr-2 pl-2">
                    <span
                         className="-mr-1 inline-flex shrink-0 cursor-grab touch-none text-fg-subtle opacity-0 transition-opacity group-hover/header:opacity-100 active:cursor-grabbing"
                         aria-label={t('column.dragColumn', 'Przeciągnij kolumnę')}
                         {...dragHandleProps}
                    >
                         <GripVertical className="size-3.5" strokeWidth={1.75} />
                    </span>

                    <div className="relative flex" ref={colorPickerRef}>
                         <button
                              type="button"
                              onClick={() => setShowColorPicker((p) => !p)}
                              className="grid size-4 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-accent"
                              title={t('column.changeColor', 'Zmień kolor statusu')}
                              aria-label={t('column.changeColor', 'Zmień kolor statusu')}
                         >
                              <Dot color={dotColor} />
                         </button>
                         {showColorPicker && (
                              <div className="absolute top-6 left-0 z-50 flex gap-1.5 rounded-lg bg-bg-raised p-2 shadow-overlay">
                                   {DOT_COLORS.map((c) => (
                                        <button
                                             key={c}
                                             type="button"
                                             onClick={() => handleDotChange(c)}
                                             aria-label={c}
                                             className={`grid size-5 place-items-center rounded-full hover:bg-bg-hover ${c === dotColor ? 'ring-2 ring-border-control' : ''}`}
                                        >
                                             <Dot color={c} />
                                        </button>
                                   ))}
                              </div>
                         )}
                    </div>

                    <input
                         type="text"
                         defaultValue={column.title}
                         onFocus={handleTitleFocus}
                         onBlur={handleTitleBlur}
                         onKeyDown={handleTitleKeyDown}
                         aria-label={t('column.columnTitle')}
                         className={`min-w-0 flex-1 rounded-sm bg-transparent px-1 text-body font-medium text-fg focus:outline-none ${isEditingTitle ? 'bg-bg-hover' : 'hover:bg-bg-hover'}`}
                         placeholder={t('column.columnTitle')}
                    />

                    <span className="text-caption text-fg-subtle tabular-nums">{localTasks.length}</span>
                    <IconButton aria-label={t('column.addTask')} size="sm" className="size-6" icon={<Plus />} onClick={() => onOpenAddTask(column.id)} />
                    <IconButton
                         aria-label={t('column.removeColumn', 'Usuń kolumnę')}
                         size="sm"
                         className="size-6 opacity-0 group-hover/header:opacity-100 hover:text-danger focus-visible:opacity-100"
                         icon={<X />}
                         onClick={handleRemoveClick}
                    />
               </div>

               <Droppable droppableId={column.id} type="TASK">
                    {(provided, snapshot) => (
                         <div
                              ref={(el) => {
                                   provided.innerRef(el);
                                   scrollContainerRef.current = el;
                                   onRegisterScrollRef?.(column.id, el);
                              }}
                              {...provided.droppableProps}
                              className={`flex min-h-12 flex-col gap-2 overflow-y-auto px-2 transition-colors ${snapshot.isDraggingOver ? 'bg-bg-hover/50' : ''}`}
                              style={{ maxHeight: 'calc(100vh - 220px)', overflowAnchor: 'none' }}
                         >
                              {localTasks.map((task, idx) => (
                                   <Draggable key={task.id} draggableId={task.id} index={idx}>
                                        {(dragProvided, dragSnapshot) => (
                                             <div
                                                  ref={dragProvided.innerRef}
                                                  {...dragProvided.draggableProps}
                                                  {...dragProvided.dragHandleProps}
                                                  className={dragSnapshot.isDragging ? 'rotate-[1.5deg] rounded-lg shadow-drag ring-1 ring-accent' : ''}
                                             >
                                                  <Task
                                                       task={task}
                                                       taskIndex={idx}
                                                       columnId={column.id}
                                                       onRemoveTask={onRemoveTask}
                                                       onOpenTaskDetail={onOpenTaskDetail}
                                                       priorities={priorities}
                                                       onFilterByAssignee={onFilterByAssignee}
                                                       activeFilterAssigneeId={activeFilterAssigneeId}
                                                  />
                                             </div>
                                        )}
                                   </Draggable>
                              ))}
                              {provided.placeholder}
                         </div>
                    )}
               </Droppable>

               <div className="p-2">
                    <AddTaskForm
                         boardId={column.boardId}
                         columnId={column.id}
                         onTaskAdded={onTaskAdded}
                         currentUser={currentUser}
                         selectedTaskId={selectedTaskId}
                         onOpenAddTask={onOpenAddTask}
                    />
               </div>
          </div>
     );
};

/**
 * Picks the design-system dot colour for a column from its name (Kolejka, Dziś, W toku,
 * Do akceptacji, Gotowe and English equivalents), falling back to its position.
 *
 * @param title - Column title.
 * @param order - Column position, used when the name is not recognised.
 * @returns Token colour of the status dot.
 */
export function getColumnDotColor(title: string, order: number): DotColor {
     const name = title.toLowerCase();
     if (/(gotowe|done|zrobione|complete)/.test(name)) return 'mint';
     if (/(akcept|review|qa|test|validation|weryfik)/.test(name)) return 'amber';
     if (/(w toku|progress|w trakcie|doing)/.test(name)) return 'violet';
     if (/(dziś|dzis|today|sprint)/.test(name)) return 'blue';
     if (/(kolejka|backlog|to do|todo|do zrobienia|queue)/.test(name)) return 'slate';
     if (/(blok|blocked)/.test(name)) return 'rose';
     return DOT_COLORS[order % DOT_COLORS.length];
}

export default React.memo(Column);
