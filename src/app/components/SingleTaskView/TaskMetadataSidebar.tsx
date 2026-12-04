'use client';

import { useState, useRef, useEffect, useCallback, type ReactNode } from 'react';
import { CalendarDays, Check, ChevronLeft, ChevronRight, CornerUpLeft, Repeat, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Avatar, AvatarEmpty, Dot, PriorityIcon, type DotColor } from '@/components/ui';
import { cn } from '@/lib/utils';
import { getDueState } from '@/lib/format-date';
import { DOT_COLORS, getColumnDotColor } from '@/lib/column-dot';
import { Column, TaskType, Priority } from '@/app/types/globalTypes';
import { getPriorities } from '@/app/lib/api';

interface TaskMetadataSidebarProps {
     task: {
          creator: {
               id?: string;
               name?: string | null;
               image?: string | null;
               custom_name?: string | null;
               custom_image?: string | null;
               email?: string | null;
          } | null;
          created_at?: string | null;
          updated_at?: string | null;
          start_date?: string | null;
          end_date?: string | null;
          is_recurring?: boolean;
          recurrence_interval?: number | null;
          recurrence_type?: 'daily' | 'weekly' | 'monthly' | 'yearly' | null;
          collaborators?: Array<{
               id: string;
               name?: string | null;
               image?: string | null;
               custom_name?: string | null;
               custom_image?: string | null;
               email?: string | null;
          }> | null;
          type?: TaskType;
          parent_id?: string | null;
     };
     columns: Column[];
     selectedAssignees?: TaskMetadataSidebarProps['task']['collaborators'];
     localColumnId?: string;
     onRecurringModalOpen: () => void;
     onOpenTask?: (taskId: string) => void;
     onTypeChange?: (type: TaskType) => void;
     canChangeType?: boolean;
     availableUsers?: Array<{ id: string; name?: string | null; image?: string | null; custom_name?: string | null; custom_image?: string | null; email: string }>;
     formAssignees?: Array<{ id: string; name?: string | null; image?: string | null; custom_name?: string | null; custom_image?: string | null; email: string }>;
     onAssigneesChange?: (userIds: string[]) => void;
     selectedPriority?: string | null;
     onPriorityChange?: (priorityId: string | null) => void;
     onColumnChange?: (newColId: string) => void;
     startDate?: string;
     endDate?: string;
     onDateChange?: (type: 'start' | 'end', value: string) => void;
     completed?: boolean;
     onCompletionToggle?: (completed: boolean) => void;
     /** Extra sections rendered under the properties (e.g. the agent brief). */
     children?: ReactNode;
}

/** Ghost trigger shared by all property values: aligned with the text, hover background only. */
const PROP_TRIGGER =
     '-mx-2 inline-flex h-7 max-w-full min-w-0 items-center gap-2 rounded-md px-2 text-left text-body whitespace-nowrap text-fg transition-colors [&_svg]:shrink-0 hover:bg-bg-hover focus-visible:outline-2 focus-visible:outline-accent';

/** Floating list of a property picker. */
const MENU_PANEL = 'absolute left-0 z-50 mt-1 min-w-52 overflow-hidden rounded-lg bg-bg-raised py-1 shadow-overlay';

/** Row of a property picker list. */
const menuItemClass = (active: boolean) =>
     cn('flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-body transition-colors hover:bg-bg-hover', active ? 'text-fg' : 'text-fg-muted hover:text-fg');

const getDisplayData = (
     user: { name?: string | null; image?: string | null; custom_name?: string | null; custom_image?: string | null; email?: string | null } | null,
) => {
     if (!user) return { name: 'Nieznany', image: '' };
     return {
          name: user.custom_name || user.name || user.email || 'Użytkownik',
          image: user.custom_image || user.image || '',
     };
};

/**
 * Closes a popover on outside click or Escape.
 *
 * @param open - Whether the popover is open.
 * @param setOpen - State setter of the popover.
 * @returns Ref to attach to the popover root.
 */
function usePopover(open: boolean, setOpen: (open: boolean) => void) {
     const ref = useRef<HTMLDivElement>(null);
     useEffect(() => {
          if (!open) return;
          const handleClick = (e: MouseEvent) => {
               if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
          };
          const handleKey = (e: KeyboardEvent) => {
               if (e.key === 'Escape') {
                    e.stopPropagation();
                    setOpen(false);
               }
          };
          // Defer so the click that opened the popover does not close it
          const timer = setTimeout(() => {
               document.addEventListener('mousedown', handleClick, true);
               document.addEventListener('keydown', handleKey, true);
          }, 0);
          return () => {
               clearTimeout(timer);
               document.removeEventListener('mousedown', handleClick, true);
               document.removeEventListener('keydown', handleKey, true);
          };
     }, [open, setOpen]);
     return ref;
}

type AssigneeUser = { id: string; name?: string | null; image?: string | null; custom_name?: string | null; custom_image?: string | null; email?: string | null };

/**
 * Multi-select of the people assigned to the task.
 *
 * @param props.assignees - Currently assigned users.
 * @param props.availableUsers - Users that can be assigned.
 * @param props.canEdit - Whether the picker opens.
 * @param props.onAssigneesChange - Called with the full list of assigned user ids.
 */
const AssigneesPicker = ({ assignees, availableUsers, canEdit, onAssigneesChange, noAssignedLabel }: {
     assignees: AssigneeUser[];
     availableUsers: AssigneeUser[];
     canEdit: boolean;
     onAssigneesChange?: (userIds: string[]) => void;
     noAssignedLabel: string;
}) => {
     const [open, setOpen] = useState(false);
     const ref = usePopover(open, setOpen);

     const toggleUser = useCallback((userId: string) => {
          if (!onAssigneesChange) return;
          const currentIds = assignees.map((a) => a.id);
          const newIds = currentIds.includes(userId) ? currentIds.filter((id) => id !== userId) : [...currentIds, userId];
          onAssigneesChange(newIds);
     }, [assignees, onAssigneesChange]);

     const isSelected = (userId: string) => assignees.some((a) => a.id === userId);
     const first = assignees[0] ? getDisplayData(assignees[0]) : null;

     return (
          <div className="relative min-w-0 flex-1" ref={ref}>
               <button type="button" disabled={!canEdit} onClick={() => setOpen((p) => !p)} className={cn(PROP_TRIGGER, !first && 'text-fg-subtle')}>
                    {first ? (
                         <>
                              <span className="inline-flex items-center [&>*+*]:-ml-1.5">
                                   {assignees.slice(0, 3).map((a) => {
                                        const { name, image } = getDisplayData(a);
                                        return <Avatar key={a.id} name={name} src={image} size="sm" />;
                                   })}
                              </span>
                              <span className="truncate">{assignees.length === 1 ? first.name : `${first.name} +${assignees.length - 1}`}</span>
                         </>
                    ) : (
                         <>
                              <AvatarEmpty size="sm" />
                              <span className="truncate">{noAssignedLabel}</span>
                         </>
                    )}
               </button>

               {open && (
                    <div className={MENU_PANEL}>
                         <ul className="max-h-60 overflow-auto">
                              {availableUsers.map((user) => {
                                   const selected = isSelected(user.id);
                                   const { name, image } = getDisplayData(user);
                                   return (
                                        <li key={user.id}>
                                             <button type="button" className={menuItemClass(selected)} onClick={() => toggleUser(user.id)}>
                                                  <Avatar name={name} src={image} size="sm" />
                                                  <span className="flex-1 truncate">{name}</span>
                                                  {selected && <Check className="size-4 text-accent-text" strokeWidth={2} />}
                                             </button>
                                        </li>
                                   );
                              })}
                         </ul>
                    </div>
               )}
          </div>
     );
};

const DAYS_PL = ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So', 'Nd'];
const MONTHS_PL = ['Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec', 'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'];

function formatDisplayDate(dateStr: string): string {
     if (!dateStr) return '';
     const d = new Date(dateStr + 'T00:00:00');
     return `${d.getDate()} ${MONTHS_PL[d.getMonth()].slice(0, 3).toLowerCase()} ${d.getFullYear()}`;
}

function getDaysInMonth(year: number, month: number) {
     const firstDay = new Date(year, month, 1);
     const lastDay = new Date(year, month + 1, 0);
     const days: (number | null)[] = [];
     let startDay = firstDay.getDay();
     startDay = startDay === 0 ? 6 : startDay - 1; // Monday first
     for (let i = 0; i < startDay; i++) days.push(null);
     for (let d = 1; d <= lastDay.getDate(); d++) days.push(d);
     return days;
}

/**
 * Date property with a Monday-first month picker.
 *
 * @param props.value - ISO date (YYYY-MM-DD) or empty string.
 * @param props.onChange - Called with the new ISO date, or '' when cleared.
 * @param props.min - Earliest selectable ISO date.
 * @param props.highlightDue - Colours the value by due state (overdue, soon).
 */
const DateField = ({ value, onChange, min, highlightDue = false }: { value: string; onChange: (v: string) => void; min?: string; highlightDue?: boolean }) => {
     const dueState = highlightDue && value ? getDueState(value) : null;
     const tone = dueState === 'overdue' ? 'text-danger' : dueState === 'soon' ? 'text-warning' : 'text-fg';
     const [open, setOpen] = useState(false);
     const ref = useRef<HTMLDivElement>(null);
     const today = new Date();
     const selected = value ? new Date(value + 'T00:00:00') : null;
     const [viewYear, setViewYear] = useState(selected?.getFullYear() || today.getFullYear());
     const [viewMonth, setViewMonth] = useState(selected?.getMonth() ?? today.getMonth());

     useEffect(() => {
          if (!open) return;
          const handleClick = (e: MouseEvent) => {
               if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
          };
          const handleKey = (e: KeyboardEvent) => {
               if (e.key === 'Escape') setOpen(false);
          };
          const timer = setTimeout(() => {
               document.addEventListener('mousedown', handleClick, true);
               document.addEventListener('keydown', handleKey);
          }, 10);
          return () => { clearTimeout(timer); document.removeEventListener('mousedown', handleClick, true); document.removeEventListener('keydown', handleKey); };
     }, [open]);

     useEffect(() => {
          if (open && selected) {
               setViewYear(selected.getFullYear());
               setViewMonth(selected.getMonth());
          }
     }, [open]);

     const days = getDaysInMonth(viewYear, viewMonth);

     const handleSelect = (day: number) => {
          const m = String(viewMonth + 1).padStart(2, '0');
          const d = String(day).padStart(2, '0');
          onChange(`${viewYear}-${m}-${d}`);
          setOpen(false);
     };

     const prevMonth = () => {
          if (viewMonth === 0) { setViewMonth(11); setViewYear((y) => y - 1); }
          else setViewMonth((m) => m - 1);
     };
     const nextMonth = () => {
          if (viewMonth === 11) { setViewMonth(0); setViewYear((y) => y + 1); }
          else setViewMonth((m) => m + 1);
     };

     const isDisabled = (day: number) => {
          if (!min) return false;
          const m = String(viewMonth + 1).padStart(2, '0');
          const d = String(day).padStart(2, '0');
          return `${viewYear}-${m}-${d}` < min;
     };

     const isToday = (day: number) => day === today.getDate() && viewMonth === today.getMonth() && viewYear === today.getFullYear();
     const isSelected = (day: number) => selected && day === selected.getDate() && viewMonth === selected.getMonth() && viewYear === selected.getFullYear();

     return (
          <div className="relative min-w-0 flex-1" ref={ref}>
               <div className="group relative flex items-center">
                    {value ? (
                         <>
                              <button type="button" onClick={() => setOpen((p) => !p)} className={PROP_TRIGGER}>
                                   <CalendarDays className="size-4 text-fg-subtle" strokeWidth={1.75} />
                                   <span className={tone}>{formatDisplayDate(value)}</span>
                              </button>
                              <button
                                   type="button"
                                   onClick={() => onChange('')}
                                   aria-label="Usuń termin"
                                   className="ml-1 inline-grid size-6 place-items-center rounded-md text-fg-subtle opacity-0 transition-opacity group-hover:opacity-100 hover:bg-bg-hover hover:text-fg focus-visible:opacity-100"
                              >
                                   <X className="size-3.5" strokeWidth={1.75} />
                              </button>
                         </>
                    ) : (
                         <button type="button" onClick={() => setOpen((p) => !p)} className={cn(PROP_TRIGGER, 'text-fg-subtle')}>
                              <CalendarDays className="size-4" strokeWidth={1.75} />
                              <span>Ustaw</span>
                         </button>
                    )}
               </div>

               {open && (
                    <div className="absolute right-0 md:left-0 md:right-auto mt-1 bg-bg-raised rounded-lg shadow-overlay z-[200] p-3 w-64">
                         {/* Month/Year header */}
                         <div className="flex items-center justify-between mb-3">
                              <button type="button" aria-label="Poprzedni miesiąc" onClick={prevMonth} className="p-1 rounded hover:bg-bg-hover text-fg-muted hover:text-fg transition">
                                   <ChevronLeft className="size-4" strokeWidth={1.75} />
                              </button>
                              <span className="text-small font-medium text-fg">
                                   {MONTHS_PL[viewMonth]} {viewYear}
                              </span>
                              <button type="button" aria-label="Następny miesiąc" onClick={nextMonth} className="p-1 rounded hover:bg-bg-hover text-fg-muted hover:text-fg transition">
                                   <ChevronRight className="size-4" strokeWidth={1.75} />
                              </button>
                         </div>

                         {/* Day headers */}
                         <div className="grid grid-cols-7 gap-0 mb-1">
                              {DAYS_PL.map((d) => (
                                   <div key={d} className="text-center text-caption font-medium text-fg-subtle py-1">{d}</div>
                              ))}
                         </div>

                         {/* Days grid */}
                         <div className="grid grid-cols-7 gap-0">
                              {days.map((day, i) => (
                                   <div key={i} className="aspect-square flex items-center justify-center">
                                        {day ? (
                                             <button
                                                  type="button"
                                                  onClick={() => !isDisabled(day) && handleSelect(day)}
                                                  disabled={isDisabled(day)}
                                                  className={`w-7 h-7 rounded-md text-small transition flex items-center justify-center ${
                                                       isSelected(day)
                                                            ? 'bg-accent text-accent-fg font-semibold'
                                                            : isToday(day)
                                                            ? 'bg-bg-active text-fg'
                                                            : isDisabled(day)
                                                            ? 'text-fg-subtle cursor-not-allowed'
                                                            : 'text-fg-muted hover:bg-bg-hover cursor-pointer'
                                                  }`}
                                             >
                                                  {day}
                                             </button>
                                        ) : null}
                                   </div>
                              ))}
                         </div>

                         {/* Today button */}
                         <button
                              onClick={() => {
                                   const t = new Date();
                                   handleSelect(t.getDate());
                                   setViewMonth(t.getMonth());
                                   setViewYear(t.getFullYear());
                              }}
                              className="mt-2 w-full rounded-md py-1 text-small text-accent-text transition hover:bg-bg-hover"
                         >
                              Dzisiaj
                         </button>
                         {value && (
                              <button
                                   onClick={() => { onChange(''); setOpen(false); }}
                                   className="w-full rounded-md py-1 text-small text-fg-muted transition hover:bg-bg-hover hover:text-danger"
                              >
                                   Usuń termin
                              </button>
                         )}
                    </div>
               )}
          </div>
     );
};


/**
 * Status dot colour of a column: the user's pick from the board (stored per column),
 * otherwise derived from the column name.
 *
 * @param col - Board column.
 * @param idx - Column position.
 * @returns Token colour of the dot.
 */
function getStatusDot(col: Column, idx: number): DotColor {
     if (typeof window !== 'undefined') {
          const saved = localStorage.getItem(`col-dot-${col.id}`);
          if (saved && (DOT_COLORS as readonly string[]).includes(saved)) return saved as DotColor;
     }
     return getColumnDotColor(col.title, col.order ?? idx);
}

/**
 * Status (board column) picker with a "move to next column" shortcut and the done checkbox.
 *
 * @param props.columns - Board columns in order.
 * @param props.value - Current column id.
 * @param props.onChange - Called with the new column id.
 * @param props.completed - Whether the task is done.
 * @param props.onCompletionToggle - Toggles the done state.
 */
const StatusPicker = ({ columns, value, onChange, completed, onCompletionToggle }: {
     columns: Column[];
     value: string;
     onChange: (id: string) => void;
     completed?: boolean;
     onCompletionToggle?: (completed: boolean) => void;
}) => {
     const [open, setOpen] = useState(false);
     const ref = usePopover(open, setOpen);

     const currentIndex = columns.findIndex((c) => c.id === value);
     const current = currentIndex >= 0 ? columns[currentIndex] : null;
     const nextColumn = currentIndex >= 0 && currentIndex < columns.length - 1 ? columns[currentIndex + 1] : null;

     return (
          <div className="relative flex min-w-0 flex-1 items-center gap-1" ref={ref}>
               <button type="button" onClick={() => setOpen((p) => !p)} className={PROP_TRIGGER}>
                    {current && <Dot color={getStatusDot(current, currentIndex)} />}
                    <span className="truncate">{current?.title || 'Brak'}</span>
               </button>
               {nextColumn && !completed && (
                    <button
                         type="button"
                         onClick={() => onChange(nextColumn.id)}
                         title={`Przenieś do: ${nextColumn.title}`}
                         aria-label={`Przenieś do: ${nextColumn.title}`}
                         className="inline-grid size-6 place-items-center rounded-md text-fg-subtle transition-colors hover:bg-bg-hover hover:text-fg"
                    >
                         <ChevronRight className="size-4" strokeWidth={1.75} />
                    </button>
               )}
               {onCompletionToggle && (
                    <button
                         type="button"
                         onClick={() => onCompletionToggle(!completed)}
                         aria-pressed={completed}
                         title={completed ? 'Oznacz jako niezrobione' : 'Oznacz jako zrobione'}
                         className={cn(
                              'ml-auto inline-grid size-5 shrink-0 place-items-center rounded-sm border transition-colors',
                              completed ? 'border-accent bg-accent text-accent-fg' : 'border-border-control text-transparent hover:text-fg-subtle',
                         )}
                    >
                         <Check className="size-3.5" strokeWidth={2.5} />
                    </button>
               )}

               {open && (
                    <div className={cn(MENU_PANEL, 'top-full')}>
                         {columns.map((col, idx) => (
                              <button key={col.id} type="button" onClick={() => { onChange(col.id); setOpen(false); }} className={menuItemClass(col.id === value)}>
                                   <Dot color={getStatusDot(col, idx)} />
                                   <span className="flex-1 truncate">{col.title}</span>
                                   {col.id === value && <Check className="size-4 text-accent-text" strokeWidth={2} />}
                              </button>
                         ))}
                    </div>
               )}
          </div>
     );
};

/**
 * Priority picker showing the 3-bar glyph.
 *
 * @param props.selectedPriority - Current priority id.
 * @param props.onChange - Called with the new priority id.
 */
const PriorityPicker = ({ selectedPriority, onChange }: { selectedPriority: string | null; onChange: (id: string | null) => void }) => {
     const { t } = useTranslation();
     const [open, setOpen] = useState(false);
     const [priorities, setPriorities] = useState<Priority[]>([]);
     const ref = usePopover(open, setOpen);

     const labelMap: Record<string, string> = {
          Low: t('priority.low'),
          Normal: t('priority.normal'),
          Medium: t('priority.medium'),
          High: t('priority.high'),
          Urgent: t('priority.urgent'),
     };
     const getLabel = (p: Priority) => labelMap[p.label] || p.label;

     useEffect(() => {
          getPriorities().then(setPriorities).catch(() => {});
     }, []);

     const current = priorities.find((p) => p.id === selectedPriority);
     const sorted = [...priorities].sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0));

     return (
          <div className="relative min-w-0 flex-1" ref={ref}>
               <button type="button" onClick={() => setOpen((p) => !p)} className={cn(PROP_TRIGGER, !current && 'text-fg-subtle')}>
                    {current ? (
                         <>
                              <PriorityIcon level={current.label.toLowerCase()} />
                              <span>{getLabel(current)}</span>
                         </>
                    ) : (
                         <span>Brak</span>
                    )}
               </button>

               {open && (
                    <div className={MENU_PANEL}>
                         {sorted.map((p) => (
                              <button key={p.id} type="button" onClick={() => { onChange(p.id); setOpen(false); }} className={menuItemClass(p.id === selectedPriority)}>
                                   <span className="inline-flex w-4 justify-center">
                                        <PriorityIcon level={p.label.toLowerCase()} />
                                   </span>
                                   <span className="flex-1">{getLabel(p)}</span>
                                   {p.id === selectedPriority && <Check className="size-4 text-accent-text" strokeWidth={2} />}
                              </button>
                         ))}
                    </div>
               )}
          </div>
     );
};

const RECURRENCE_UNITS: Record<'daily' | 'weekly' | 'monthly' | 'yearly', [string, string]> = {
     daily: ['dzień', 'dni'],
     weekly: ['tydzień', 'tygodni'],
     monthly: ['miesiąc', 'miesięcy'],
     yearly: ['rok', 'lat'],
};

/**
 * Short date and time that fits the value column on one line, e.g. "3 gru 2026, 18:32".
 *
 * @param iso - ISO timestamp.
 * @param locale - Interface language.
 * @returns Formatted date, or an empty string for an invalid timestamp.
 */
function formatCreatedAt(iso: string, locale: string): string {
     const date = new Date(iso);
     if (Number.isNaN(date.getTime())) return '';
     return date.toLocaleString(locale, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/**
 * One property row: label (dt) and value (dd).
 *
 * @param props.label - Property name.
 * @param props.children - Property value or picker.
 */
const PropRow = ({ label, children }: { label: string; children: ReactNode }) => (
     <>
          <dt className="flex h-8 items-center text-small whitespace-nowrap text-fg-muted">{label}</dt>
          <dd className="flex min-h-8 min-w-0 items-center">{children}</dd>
     </>
);

/**
 * Right panel of the task view: task properties as a dt/dd list, followed by extra sections.
 *
 * @param props - {@link TaskMetadataSidebarProps}.
 * @returns The properties panel.
 */
const TaskMetadataSidebar = ({
     task,
     columns,
     selectedAssignees = [],
     localColumnId,
     onRecurringModalOpen,
     onOpenTask,
     availableUsers,
     formAssignees,
     onAssigneesChange,
     selectedPriority,
     onPriorityChange,
     onColumnChange,
     startDate,
     endDate,
     onDateChange,
     completed,
     onCompletionToggle,
     children,
}: TaskMetadataSidebarProps) => {
     const { t, i18n } = useTranslation();
     const currentColumnTitle = columns.find((c) => c.id === localColumnId)?.title || 'Brak';
     const isSubtask = Boolean(task.parent_id);
     const assignees = selectedAssignees || [];
     const creator = task.creator ? getDisplayData(task.creator) : null;
     const recurrence = task.is_recurring && task.recurrence_interval && task.recurrence_type ? RECURRENCE_UNITS[task.recurrence_type] : null;

     return (
          <aside className="w-full shrink-0 text-fg md:w-[344px] md:border-l md:border-border-subtle">
               <div className="flex flex-col gap-6 py-2 md:p-5">
                    <section aria-labelledby="task-props-heading">
                         <h3 id="task-props-heading" className="mb-2 text-caption font-medium tracking-wide text-fg-subtle uppercase">
                              Właściwości
                         </h3>
                         <dl className="grid grid-cols-[112px_minmax(0,1fr)] gap-x-3 gap-y-0.5">
                              <PropRow label="Status">
                                   {onColumnChange ? (
                                        <StatusPicker columns={columns} value={localColumnId || ''} onChange={onColumnChange} completed={completed} onCompletionToggle={onCompletionToggle} />
                                   ) : (
                                        <span className="text-body text-fg">{currentColumnTitle}</span>
                                   )}
                              </PropRow>

                              <PropRow label={t('taskMeta.assigned')}>
                                   <AssigneesPicker
                                        assignees={formAssignees || assignees}
                                        availableUsers={availableUsers || []}
                                        canEdit={!!onAssigneesChange}
                                        onAssigneesChange={onAssigneesChange}
                                        noAssignedLabel={t('taskMeta.noAssigned')}
                                   />
                              </PropRow>

                              {onPriorityChange && (
                                   <PropRow label={t('listView.priority')}>
                                        <PriorityPicker selectedPriority={selectedPriority ?? null} onChange={onPriorityChange} />
                                   </PropRow>
                              )}

                              {onDateChange && (
                                   <>
                                        <PropRow label={t('taskDates.startDate')}>
                                             <DateField value={startDate || ''} onChange={(v) => onDateChange('start', v)} />
                                        </PropRow>
                                        <PropRow label={t('taskDates.dueDate')}>
                                             <DateField value={endDate || ''} onChange={(v) => onDateChange('end', v)} min={startDate || undefined} highlightDue={!completed} />
                                        </PropRow>
                                   </>
                              )}

                              <PropRow label="Powtarzanie">
                                   <button type="button" onClick={onRecurringModalOpen} className={cn(PROP_TRIGGER, !recurrence && 'text-fg-subtle')}>
                                        <Repeat className="size-4 text-fg-subtle" strokeWidth={1.75} />
                                        <span>{recurrence ? `Co ${task.recurrence_interval} ${task.recurrence_interval === 1 ? recurrence[0] : recurrence[1]}` : 'Ustaw'}</span>
                                   </button>
                              </PropRow>

                              {isSubtask && task.parent_id && onOpenTask && (
                                   <PropRow label={t('taskMeta.subtask')}>
                                        <button type="button" onClick={() => onOpenTask(task.parent_id!)} className={cn(PROP_TRIGGER, 'text-accent-text')}>
                                             <CornerUpLeft className="size-4" strokeWidth={1.75} />
                                             <span>{t('taskMeta.viewStory')}</span>
                                        </button>
                                   </PropRow>
                              )}

                              {creator && (
                                   <PropRow label="Utworzył">
                                        <span className="inline-flex min-w-0 items-center gap-2 text-body text-fg">
                                             <Avatar name={creator.name} src={creator.image} size="sm" />
                                             <span className="truncate">{creator.name}</span>
                                        </span>
                                   </PropRow>
                              )}

                              {task.created_at && (
                                   <PropRow label="Utworzono">
                                        <span className="truncate text-body text-fg-muted tabular-nums">{formatCreatedAt(task.created_at, i18n.language)}</span>
                                   </PropRow>
                              )}
                         </dl>
                    </section>

                    {children}
               </div>
          </aside>
     );
};

export default TaskMetadataSidebar;
