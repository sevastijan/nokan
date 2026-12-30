'use client';

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { Bug, Check, ChevronDown, CircleAlert, CornerDownRight, Layers, Link2, Loader2, MoreHorizontal, ChevronLeft, SquareCheck, Trash2, X } from 'lucide-react';
import { Button, IconButton, TaskKey } from '@/components/ui';
import { cn } from '@/lib/utils';
import { TaskType } from '@/app/types/globalTypes';
import ConfirmDialog from './ConfirmDialog';
import Link from 'next/link';

/** Autosave state shown next to the breadcrumbs. */
export type SaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'error';

interface TaskHeaderProps {
     isNewTask: boolean;
     taskId?: string;
     /** Human-readable task key such as `NG-12`. */
     taskKey?: string | null;
     boardId?: string;
     /** Board name shown as the first crumb. */
     boardTitle?: string;
     /** Task title, used in the delete confirmation. */
     title?: string;
     saveState: SaveState;
     onCopyLink: () => void;
     onClose: () => void;
     /** Task page only: goes back to the previous page. Shows a back button at the start of the header. */
     onBack?: () => void;
     /** Task page only: makes the board name in the path a link to the board. */
     boardHref?: string;
     /** Deletes the task; the menu entry is hidden when omitted. */
     onDelete?: () => void;
     taskType?: TaskType;
     onTypeChange?: (type: TaskType) => void;
     canChangeType?: boolean;
     isSubtask?: boolean;
}

const TYPE_META: Record<TaskType | 'subtask', { label: string; Icon: typeof SquareCheck; tone: string }> = {
     task: { label: 'Zadanie', Icon: SquareCheck, tone: 'text-fg-muted' },
     story: { label: 'Story', Icon: Layers, tone: 'text-info' },
     bug: { label: 'Błąd', Icon: Bug, tone: 'text-danger' },
     subtask: { label: 'Podzadanie', Icon: CornerDownRight, tone: 'text-fg-muted' },
};

const TYPE_OPTIONS: TaskType[] = ['task', 'story', 'bug'];

const menuItemClass = (focus: boolean, danger = false) =>
     cn(
          'flex w-full items-center gap-2 px-3 py-1.5 text-left text-body [&_svg]:size-4',
          focus && 'bg-bg-hover',
          danger ? 'text-danger' : 'text-fg',
     );

/**
 * Quiet autosave indicator ("Zapisywanie…", "Zapisano", "Nie zapisano").
 *
 * @param props.state - Current {@link SaveState}.
 */
const SaveIndicator = ({ state }: { state: SaveState }) => {
     if (state === 'idle') return null;
     const content = {
          pending: { icon: null, text: 'Niezapisane zmiany', tone: 'text-fg-subtle' },
          saving: { icon: <Loader2 className="size-3.5 animate-spin" strokeWidth={1.75} />, text: 'Zapisywanie…', tone: 'text-fg-subtle' },
          saved: { icon: <Check className="size-3.5" strokeWidth={2} />, text: 'Zapisano', tone: 'text-fg-subtle' },
          error: { icon: <CircleAlert className="size-3.5" strokeWidth={1.75} />, text: 'Nie zapisano', tone: 'text-danger' },
     }[state];
     return (
          <span role="status" aria-live="polite" className={cn('inline-flex items-center gap-1 text-caption', content.tone)}>
               {content.icon}
               {content.text}
          </span>
     );
};

/**
 * Top bar of the task view: breadcrumbs (board, type, key), autosave state and actions
 * (copy link, more, close). The title itself lives in the body.
 *
 * @param props - {@link TaskHeaderProps}.
 * @returns The 52px header bar.
 */
const TaskHeader = ({
     taskKey,
     isNewTask,
     taskId,
     boardId,
     boardTitle,
     title,
     saveState,
     onCopyLink,
     onClose,
     onBack,
     boardHref,
     onDelete,
     taskType = 'task',
     onTypeChange,
     canChangeType = true,
     isSubtask,
}: TaskHeaderProps) => {
     const { t } = useTranslation();
     const [confirmDelete, setConfirmDelete] = useState(false);
     const meta = TYPE_META[isSubtask ? 'subtask' : taskType];
     const typeEditable = Boolean(onTypeChange && !isSubtask && !isNewTask);

     const typeLabel = (
          <>
               <meta.Icon className={cn('size-4', meta.tone)} strokeWidth={1.75} />
               <span>{meta.label}</span>
          </>
     );

     return (
          <header className="flex h-[calc(56px+env(safe-area-inset-top))] shrink-0 items-center gap-2 px-3 pt-[env(safe-area-inset-top)] md:pr-4 md:pl-8">
               {onBack && <IconButton aria-label={t('common.back')} icon={<ChevronLeft className="size-6" />} onClick={onBack} className="-ml-1 lg:hidden" />}
               <nav aria-label="Ścieżka" className="flex min-w-0 items-center gap-1.5 text-small text-fg-muted">
                    {boardTitle && (
                         <>
                              {boardHref ? (
                                   <Link href={boardHref} className="truncate rounded-sm hover:text-fg focus-visible:outline-2 focus-visible:outline-accent">
                                        {boardTitle}
                                   </Link>
                              ) : (
                                   <span className="truncate">{boardTitle}</span>
                              )}
                              <span aria-hidden className="text-fg-subtle">/</span>
                         </>
                    )}
                    {isNewTask ? (
                         <span className="text-fg">{t('task.newTask', 'Nowe zadanie')}</span>
                    ) : typeEditable ? (
                         <Menu as="div" className="relative">
                              <MenuButton
                                   disabled={!canChangeType}
                                   title={!canChangeType ? 'Story z podzadaniami nie może zmienić typu' : 'Zmień typ'}
                                   className="inline-flex h-7 items-center gap-1.5 rounded-md px-1.5 text-fg transition-colors hover:bg-bg-hover disabled:cursor-not-allowed disabled:hover:bg-transparent"
                              >
                                   {typeLabel}
                                   {canChangeType && <ChevronDown className="size-3.5 text-fg-subtle" strokeWidth={1.75} />}
                              </MenuButton>
                              <MenuItems anchor="bottom start" className="z-[60] mt-1 w-44 rounded-lg bg-bg-raised py-1 shadow-overlay focus:outline-none">
                                   {TYPE_OPTIONS.map((type) => {
                                        const option = TYPE_META[type];
                                        return (
                                             <MenuItem key={type}>
                                                  {({ focus }) => (
                                                       <button type="button" onClick={() => type !== taskType && onTypeChange?.(type)} className={menuItemClass(focus)}>
                                                            <option.Icon className={option.tone} strokeWidth={1.75} />
                                                            <span className="flex-1">{option.label}</span>
                                                            {type === taskType && <Check className="text-accent-text" strokeWidth={2} />}
                                                       </button>
                                                  )}
                                             </MenuItem>
                                        );
                                   })}
                              </MenuItems>
                         </Menu>
                    ) : (
                         <span className="inline-flex items-center gap-1.5 px-1.5 text-fg">{typeLabel}</span>
                    )}
                    {taskKey && !isNewTask && <TaskKey>{taskKey}</TaskKey>}
               </nav>

               {!isNewTask && (
                    <span className="ml-2 hidden sm:inline-flex">
                         <SaveIndicator state={saveState} />
                    </span>
               )}

               <span className="flex-1" />

               {!isNewTask && taskId && boardId && (
                    <Button variant="ghost" size="sm" onClick={onCopyLink} aria-label={t('task.copyLink')} className="px-2.5">
                         <Link2 className="sm:hidden" />
                         <span className="max-sm:hidden">Kopiuj link</span>
                    </Button>
               )}

               {!isNewTask && onDelete && (
                    <Menu as="div" className="relative">
                         <MenuButton
                              aria-label="Więcej akcji"
                              className="inline-flex size-control items-center justify-center rounded-md text-fg-muted transition-colors hover:bg-bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-accent"
                         >
                              <MoreHorizontal className="size-4" strokeWidth={1.75} />
                         </MenuButton>
                         <MenuItems anchor="bottom end" className="z-[60] mt-1 w-48 rounded-lg bg-bg-raised py-1 shadow-overlay focus:outline-none">
                              <MenuItem>
                                   {({ focus }) => (
                                        <button type="button" onClick={() => setConfirmDelete(true)} className={menuItemClass(focus, true)}>
                                             <Trash2 strokeWidth={1.75} />
                                             {t('common.delete')}
                                        </button>
                                   )}
                              </MenuItem>
                         </MenuItems>
                    </Menu>
               )}

               {onBack ? (
                    <Button variant="ghost" size="sm" onClick={onClose} className="px-2.5 max-lg:hidden">
                         {t('common.close')}
                    </Button>
               ) : (
                    <IconButton aria-label={t('common.close')} icon={<X />} onClick={onClose} />
               )}

               {onDelete && (
                    <ConfirmDialog
                         isOpen={confirmDelete}
                         title={t('task.deleteTitle')}
                         message={t('task.deleteConfirm', { title: title ?? '' })}
                         confirmText={t('common.delete')}
                         cancelText={t('common.cancel')}
                         type="danger"
                         onConfirm={() => {
                              setConfirmDelete(false);
                              onDelete();
                         }}
                         onCancel={() => setConfirmDelete(false)}
                    />
               )}
          </header>
     );
};

export default TaskHeader;
