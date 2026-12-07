'use client';

import { useTranslation } from 'react-i18next';
import { MoreHorizontal, Pencil, Trash2, Star, GripVertical } from 'lucide-react';
import { Menu, Transition } from '@headlessui/react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

interface BoardListItemProps {
     board: {
          id: string;
          title: string;
          _count?: {
               tasks?: number;
               teamMembers?: number;
          };
     };
     avatarUrl?: string | null;
     isFavorite?: boolean;
     sortable?: boolean;
     onToggleFavorite?: () => void;
     onEdit: () => void;
     onDelete: () => void;
     onBoardClick: () => void;
}

/**
 * Hides a row action until the row is hovered or focused, only for fine pointers (mouse, trackpad).
 * Touch screens have no hover, so there the actions stay visible.
 */
const REVEAL_ON_HOVER = 'transition-opacity pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:group-focus-within:opacity-100';

function getInitials(title: string): string {
     const words = title.trim().split(/\s+/);
     if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
     return title.slice(0, 2).toUpperCase();
}

export const BoardListItem = ({ board, avatarUrl, isFavorite, sortable, onToggleFavorite, onEdit, onDelete, onBoardClick }: BoardListItemProps) => {
     const { t } = useTranslation();
     const taskCount = board._count?.tasks ?? 0;
     const memberCount = board._count?.teamMembers ?? 0;

     const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
          id: board.id,
          disabled: !sortable,
     });

     const style = sortable
          ? {
                 transform: CSS.Translate.toString(transform),
                 transition,
                 opacity: isDragging ? 0.5 : 1,
                 zIndex: isDragging ? 10 : undefined,
            }
          : undefined;

     return (
          <div ref={setNodeRef} style={style} className="border-b border-border-subtle last:border-b-0">
               <div
                    className="group relative flex cursor-pointer items-center gap-3 px-4 py-2.5 transition-colors hover:bg-bg-hover"
                    onClick={onBoardClick}
               >
                    {/* Avatar */}
                    <div className="shrink-0">
                         {avatarUrl ? (
                              <img
                                   src={avatarUrl}
                                   alt={board.title}
                                   className="size-8 rounded-md object-cover"
                              />
                         ) : (
                              <div className="flex size-8 items-center justify-center rounded-md bg-bg-active">
                                   <span className="text-caption font-semibold text-fg-muted">{getInitials(board.title)}</span>
                              </div>
                         )}
                    </div>

                    {/* Title + meta */}
                    <div className="flex-1 min-w-0">
                         <h3 className="truncate text-body font-medium text-fg">{board.title}</h3>
                         <p className="text-caption text-fg-subtle">
                              {taskCount} {taskCount === 1 ? 'zadanie' : taskCount < 5 ? 'zadania' : 'zadań'}
                              {memberCount > 0 && <span className="text-fg-subtle"> · </span>}
                              {memberCount > 0 && <span>{memberCount} {memberCount === 1 ? 'osoba' : memberCount < 5 ? 'osoby' : 'osób'}</span>}
                         </p>
                    </div>

                    {/* Actions: always visible on touch screens (no hover there); with a mouse they appear on hover, a set favourite star stays */}
                    <div className="flex items-center shrink-0">
                         <button
                              onClick={(e) => {
                                   e.stopPropagation();
                                   onToggleFavorite?.();
                              }}
                              className={`inline-grid size-9 place-items-center rounded-md transition hover:bg-bg-active md:size-7 ${isFavorite ? '' : REVEAL_ON_HOVER}`}
                              aria-pressed={!!isFavorite}
                              aria-label={isFavorite ? 'Usuń z ulubionych' : 'Dodaj do ulubionych'}
                         >
                              <Star
                                   className={`w-3.5 h-3.5 transition ${
                                        isFavorite ? 'fill-warning text-warning' : 'text-fg-subtle hover:text-fg-muted'
                                   }`}
                              />
                         </button>

                         <Menu as="div" className={`relative ${REVEAL_ON_HOVER}`}>
                              <Menu.Button
                                   className="inline-grid size-9 place-items-center rounded-md text-fg-subtle transition hover:bg-bg-active hover:text-fg md:size-7"
                                   onClick={(e: React.MouseEvent) => e.stopPropagation()}
                                   aria-label={t('dashboard.boardActions')}
                              >
                                   <MoreHorizontal className="w-3.5 h-3.5" />
                              </Menu.Button>

                              <Transition
                                   enter="transition ease-out duration-100"
                                   enterFrom="opacity-0 scale-95"
                                   enterTo="opacity-100 scale-100"
                                   leave="transition ease-in duration-75"
                                   leaveFrom="opacity-100 scale-100"
                                   leaveTo="opacity-0 scale-95"
                              >
                                   <Menu.Items className="absolute right-0 z-30 mt-1 w-40 rounded-lg bg-bg-raised py-1 shadow-overlay focus:outline-none">
                                        <Menu.Item>
                                             {({ active }) => (
                                                  <button
                                                       className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-body ${
                                                            active ? 'bg-bg-hover text-fg' : 'text-fg'
                                                       }`}
                                                       onClick={(e) => {
                                                            e.stopPropagation();
                                                            onEdit();
                                                       }}
                                                  >
                                                       <Pencil className="w-3.5 h-3.5" /> {t('common.edit')}
                                                  </button>
                                             )}
                                        </Menu.Item>
                                        <Menu.Item>
                                             {({ active }) => (
                                                  <button
                                                       className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-body ${
                                                            active ? 'bg-bg-hover text-danger' : 'text-danger'
                                                       }`}
                                                       onClick={(e) => {
                                                            e.stopPropagation();
                                                            onDelete();
                                                       }}
                                                  >
                                                       <Trash2 className="w-3.5 h-3.5" /> {t('common.delete')}
                                                  </button>
                                             )}
                                        </Menu.Item>
                                   </Menu.Items>
                              </Transition>
                         </Menu>

                         {/* Drag handle */}
                         {sortable && (
                              <div
                                   ref={setActivatorNodeRef}
                                   {...attributes}
                                   {...listeners}
                                   className={`inline-grid size-7 cursor-grab touch-none place-items-center rounded-md transition hover:bg-bg-active active:cursor-grabbing ${REVEAL_ON_HOVER}`}
                              >
                                   <GripVertical className="w-3.5 h-3.5 text-fg-subtle" />
                              </div>
                         )}
                    </div>
               </div>

          </div>
     );
};
