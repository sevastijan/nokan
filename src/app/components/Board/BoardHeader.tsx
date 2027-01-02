'use client';

import { useState, useRef, useCallback, useEffect, type ChangeEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ChevronLeft, MoreHorizontal, Search, X } from 'lucide-react';
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { Button, IconButton, Input, SegmentedControl, GrowingInput } from '@/components/ui';
import { ProjectAvatar } from '@/components/layout';
import { toast } from 'sonner';
import type { BoardHeaderProps } from '@/app/types/globalTypes';
import { useHasManagementAccess } from '@/app/hooks/useHasManagementAccess';
import { useGetBoardAvatarsQuery } from '@/app/store/apiSlice';
import FilterDropdown from './FilterDropdown';
import MembersDropdown from './MembersDropdown';
import BoardKeyDialog from './BoardKeyDialog';

/** Props of {@link BoardHeader}. */
interface ExtendedBoardHeaderProps extends BoardHeaderProps {
     boardId: string;
     currentUserId?: string;
     /** Owner (creator) of this board; manages members regardless of the global role. */
     boardOwnerId?: string;
     onOpenNotes: () => void;
     onOpenApiTokens?: () => void;
     /** Opens the form of a new task. */
     onAddTask: () => void;
     /** Board key used in task keys, e.g. `NG`. */
     boardKey?: string;
}

/**
 * Row of the board menu.
 *
 * @param props.onSelect - Action.
 * @param props.children - Label.
 * @param props.aside - Quiet text on the right.
 */
function BoardMenuItem({ onSelect, children, aside }: { onSelect: () => void; children: ReactNode; aside?: ReactNode }) {
     return (
          <MenuItem>
               <button type="button" onClick={onSelect} className="flex h-9 w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-3 text-left text-fg data-[focus]:bg-bg-hover max-md:h-11">
                    {children}
                    {aside && <span className="text-small text-fg-muted">{aside}</span>}
               </button>
          </MenuItem>
     );
}

/** Head of a board: thumbnail, name, view, search with filters, and one main action. */
const BoardHeader = ({
     boardTitle,
     onTitleChange,
     onTitleBlur,
     onAddColumn,
     onAddTask,
     viewMode,
     onViewModeChange,
     searchTerm,
     onSearchChange,
     priorities,
     filterPriority,
     onFilterPriorityChange,
     assignees,
     filterAssignee,
     onFilterAssigneeChange,
     boardId,
     currentUserId,
     boardOwnerId,
     onOpenNotes,
     onOpenApiTokens,
     boardKey,
     filterType,
     onFilterTypeChange,
     showSubtasks,
     onShowSubtasksChange,
}: ExtendedBoardHeaderProps) => {
     const { t } = useTranslation();
     const router = useRouter();
     const searchParams = useSearchParams();
     const [openPanel, setOpenPanel] = useState<'filter' | 'members' | null>(null);
     const [keyDialogOpen, setKeyDialogOpen] = useState(false);
     const titleRef = useRef<HTMLInputElement>(null);
     const avatarInputRef = useRef<HTMLInputElement>(null);
     const [localAvatarUrl, setLocalAvatarUrl] = useState<string | null>(null);

     // The board's creator manages it even without a global management role, as on the server
     const hasManagementAccess = useHasManagementAccess();
     const canManage = hasManagementAccess || (!!boardOwnerId && boardOwnerId === currentUserId);

     const { data: boardAvatars = {} } = useGetBoardAvatarsQuery([boardId], { skip: !boardId });
     const avatarUrl = localAvatarUrl || boardAvatars[boardId] || null;

     useEffect(() => {
          if (searchParams.get('slack') === 'connected') {
               toast.success(t('slack.connected'));
               window.history.replaceState({}, '', window.location.pathname);
          }
     }, [searchParams, t]);

     const uploadAvatar = useCallback(
          async (event: ChangeEvent<HTMLInputElement>) => {
               const file = event.target.files?.[0];
               event.target.value = '';
               if (!file || !boardId) return;
               setLocalAvatarUrl(URL.createObjectURL(file));
               const formData = new FormData();
               formData.append('file', file);
               formData.append('boardId', boardId);
               try {
                    const response = await fetch('/api/upload-board-avatar', { method: 'POST', body: formData });
                    if (!response.ok) throw new Error(String(response.status));
                    const data = await response.json();
                    setLocalAvatarUrl(`${data.url}?t=${Date.now()}`);
               } catch {
                    setLocalAvatarUrl(null);
                    toast.error('Nie udało się zapisać miniatury.');
               }
          },
          [boardId],
     );

     const closePanel = useCallback(() => setOpenPanel(null), []);
     const togglePanel = (panel: 'filter' | 'members') => setOpenPanel((open) => (open === panel ? null : panel));

     return (
          <header className="relative z-20 flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2.5 px-5 pt-[calc(10px+env(safe-area-inset-top))] pb-2.5 md:pt-[18px] md:pr-6 md:pb-3.5 md:pl-3">
               <input ref={avatarInputRef} type="file" accept="image/*" className="hidden" onChange={uploadAvatar} />
               <div className="flex min-w-0 items-center gap-2.5 max-md:flex-1">
                    <Link href="/boards" aria-label={t('nav.boards')} className="-ml-2 grid size-9 shrink-0 place-items-center rounded-full text-fg md:hidden">
                         <ChevronLeft aria-hidden className="size-6" />
                    </Link>
                    <ProjectAvatar title={boardTitle || 'Projekt'} src={avatarUrl} size="lg" />
                    <h1 className="min-w-0">
                         <GrowingInput
                              ref={titleRef}
                              aria-label={t('board.boardTitle')}
                              wrapperClassName="min-w-16 text-title text-fg md:max-w-[34vw]"
                              className="rounded-md text-title! focus:bg-bg-surface"
                              value={boardTitle}
                              onChange={onTitleChange}
                              onBlur={onTitleBlur}
                              onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
                         />
                    </h1>
               </div>
               <SegmentedControl
                    aria-label={t('board.viewMode', 'Widok')}
                    className="max-md:hidden"
                    value={viewMode}
                    onChange={onViewModeChange}
                    options={[
                         { value: 'columns', label: 'Kolumny' },
                         { value: 'list', label: 'Lista' },
                    ]}
               />
               <span className="flex-1 max-md:hidden" />
               <div className="flex items-center gap-1.5 max-md:order-last max-md:w-full">
                    <Input
                         size="sm"
                         type="search"
                         wrapperClassName="w-44 max-md:flex-1 xl:w-52"
                         aria-label={t('board.searchTasks')}
                         placeholder={t('board.searchTasks')}
                         value={searchTerm}
                         onChange={(event) => onSearchChange(event.target.value)}
                         leadingIcon={<Search />}
                         trailing={searchTerm ? <IconButton aria-label={t('common.clearFilters')} size="sm" className="-mr-1.5 size-6" icon={<X />} onClick={() => onSearchChange('')} /> : undefined}
                    />
                    <FilterDropdown
                         isOpen={openPanel === 'filter'}
                         onToggle={() => togglePanel('filter')}
                         onClose={closePanel}
                         priorities={priorities}
                         filterPriority={filterPriority}
                         onFilterPriorityChange={onFilterPriorityChange}
                         assignees={assignees}
                         filterAssignee={filterAssignee}
                         onFilterAssigneeChange={onFilterAssigneeChange}
                         filterType={filterType ?? 'all'}
                         onFilterTypeChange={onFilterTypeChange}
                    />
               </div>
               <div className="flex items-center gap-1.5">
                    {canManage && (
                         <span className="max-md:hidden">
                              <MembersDropdown boardId={boardId} currentUserId={currentUserId} isOpen={openPanel === 'members'} onToggle={() => togglePanel('members')} onClose={closePanel} />
                         </span>
                    )}
                    <Menu as="div" className="relative">
                         <MenuButton
                              aria-label={t('board.moreActions', 'Więcej akcji')}
                              className="inline-flex size-control cursor-pointer items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-bg-chrome-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-accent"
                         >
                              <MoreHorizontal className="size-5" strokeWidth={1.75} />
                         </MenuButton>
                         <MenuItems anchor="bottom end" className="z-50 mt-1 w-60 rounded-xl bg-bg-raised p-1.5 shadow-overlay focus:outline-none">
                              <BoardMenuItem onSelect={() => router.push(`/board/${boardId}/docs`)}>{t('docs.title', 'Dokumenty')}</BoardMenuItem>
                              <BoardMenuItem onSelect={() => router.push(`/board/${boardId}/testy`)}>Testy</BoardMenuItem>
                              <BoardMenuItem onSelect={onOpenNotes}>{t('board.notes')}</BoardMenuItem>
                              <BoardMenuItem onSelect={() => onShowSubtasksChange?.(!showSubtasks)}>{showSubtasks ? t('board.hideSubtasks') : t('board.showSubtasks')}</BoardMenuItem>
                              <BoardMenuItem onSelect={onAddColumn}>{t('board.addColumn')}</BoardMenuItem>
                              <BoardMenuItem onSelect={() => setTimeout(() => titleRef.current?.select())}>Zmień nazwę tablicy</BoardMenuItem>
                              <BoardMenuItem onSelect={() => avatarInputRef.current?.click()}>Zmień miniaturę</BoardMenuItem>
                              {canManage && (
                                   <BoardMenuItem onSelect={() => setKeyDialogOpen(true)} aside={boardKey}>
                                        {t('board.taskKey')}
                                   </BoardMenuItem>
                              )}
                              {canManage && onOpenApiTokens && <BoardMenuItem onSelect={onOpenApiTokens}>{t('board.api')}</BoardMenuItem>}
                         </MenuItems>
                    </Menu>
                    <Button variant="primary" className="ml-1 max-md:hidden" onClick={onAddTask}>
                         Nowe zadanie
                    </Button>
               </div>
               {canManage && <BoardKeyDialog open={keyDialogOpen} onClose={() => setKeyDialogOpen(false)} boardId={boardId} currentKey={boardKey} />}
          </header>
     );
};

export default BoardHeader;
