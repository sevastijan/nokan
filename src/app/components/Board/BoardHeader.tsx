'use client';

import { useState, useRef, useCallback, useMemo, useEffect, ChangeEvent, KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useRouter, useSearchParams } from 'next/navigation';
import { BookOpen, Camera, Code, CornerDownRight, FileText, Hash, LayoutGrid, List, MoreHorizontal, Plus, Search, X } from 'lucide-react';
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { Badge, Button, IconButton, Input, SegmentedControl } from '@/components/ui';
import { PageHeader, ProjectAvatar } from '@/components/layout';
import { toast } from 'sonner';
import { BoardHeaderProps } from '@/app/types/globalTypes';
import { useHasManagementAccess } from '@/app/hooks/useHasManagementAccess';
import { useGetBoardAvatarsQuery } from '@/app/store/apiSlice';
import FilterDropdown from './FilterDropdown';
import MembersDropdown from './MembersDropdown';
import BoardKeyDialog from './BoardKeyDialog';

interface ExtendedBoardHeaderProps extends BoardHeaderProps {
     boardId: string;
     currentUserId?: string;
     /** Owner (creator) of this board — grants member management regardless of global role */
     boardOwnerId?: string;
     onOpenNotes: () => void;
     onOpenApiTokens?: () => void;
     /** Board key used in task keys, e.g. `NG`. */
     boardKey?: string;
}

const BoardHeader = ({
     boardTitle,
     onTitleChange,
     onTitleBlur,
     onAddColumn,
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
     useEffect(() => {
          if (searchParams.get('slack') === 'connected') {
               toast.success(t('slack.connected'));
               window.history.replaceState({}, '', window.location.pathname);
          }
     }, [searchParams, t]);

     const [filterOpen, setFilterOpen] = useState(false);
     const [membersOpen, setMembersOpen] = useState(false);
     const [keyDialogOpen, setKeyDialogOpen] = useState(false);


     const hasManagementAccess = useHasManagementAccess();

     // Board creator manages members of their own board even without a global management role.
     // Mirrors the server-side rule in POST /api/invitations/send.
     const isBoardOwner = !!boardOwnerId && boardOwnerId === currentUserId;
     const canManageMembers = hasManagementAccess || isBoardOwner;
     // API tokens follow the same rule - gating them on the global role alone hid
     // the panel from board creators holding the default MEMBER role.
     const canManageApiTokens = hasManagementAccess || isBoardOwner;
     const avatarInputRef = useRef<HTMLInputElement>(null);
     const [avatarUploading, setAvatarUploading] = useState(false);
     const [localAvatarUrl, setLocalAvatarUrl] = useState<string | null>(null);

     const { data: boardAvatars = {} } = useGetBoardAvatarsQuery([boardId], { skip: !boardId });
     const avatarUrl = localAvatarUrl || boardAvatars[boardId] || null;

     const handleAvatarUpload = useCallback(async (e: ChangeEvent<HTMLInputElement>) => {
          const file = e.target.files?.[0];
          if (!file || !boardId) return;
          setAvatarUploading(true);
          try {
               const previewUrl = URL.createObjectURL(file);
               setLocalAvatarUrl(previewUrl);
               const formData = new FormData();
               formData.append('file', file);
               formData.append('boardId', boardId);
               const res = await fetch('/api/upload-board-avatar', { method: 'POST', body: formData });
               if (res.ok) {
                    const data = await res.json();
                    setLocalAvatarUrl(data.url + '?t=' + Date.now());
               }
          } catch (err) {
               console.error('Avatar upload failed:', err);
               setLocalAvatarUrl(null);
          } finally {
               setAvatarUploading(false);
               if (avatarInputRef.current) avatarInputRef.current.value = '';
          }
     }, [boardId]);


     const handleSearchInputChange = useCallback((e: ChangeEvent<HTMLInputElement>) => onSearchChange(e.target.value), [onSearchChange]);
     const handleTitleKeyDown = useCallback((e: KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }, []);
     const handleFilterToggle = useCallback(() => { setFilterOpen((p) => !p); setMembersOpen(false); }, []);
     const handleFilterClose = useCallback(() => setFilterOpen(false), []);
     const handleMembersToggle = useCallback(() => { setMembersOpen((p) => !p); setFilterOpen(false); }, []);
     const handleMembersClose = useCallback(() => setMembersOpen(false), []);

     const hasActiveFilters = useMemo(() => filterPriority !== null || filterAssignee !== null || filterType !== 'all', [filterPriority, filterAssignee, filterType]);

     const boardAvatar = (
          <button
               type="button"
               onClick={() => avatarInputRef.current?.click()}
               className="group/avatar relative shrink-0 rounded-sm focus-visible:outline-2 focus-visible:outline-accent"
               title="Zmień awatar projektu"
               aria-label="Zmień awatar projektu"
          >
               <ProjectAvatar title={boardTitle || 'Projekt'} src={avatarUrl} />
               <span className="absolute inset-0 grid place-items-center rounded-sm bg-overlay opacity-0 transition-opacity group-hover/avatar:opacity-100">
                    <Camera className="size-3 text-fg" strokeWidth={1.75} />
               </span>
               {avatarUploading && (
                    <span className="absolute inset-0 grid place-items-center rounded-sm bg-overlay">
                         <span className="size-3 animate-spin rounded-full border-2 border-fg/30 border-t-fg" />
                    </span>
               )}
          </button>
     );

     const menuItemClass = (active: boolean) => `flex w-full items-center gap-2 px-3 py-1.5 text-left text-body [&_svg]:size-4 ${active ? 'bg-bg-hover text-fg' : 'text-fg'}`;

     return (
          <div className="sticky top-11 z-20 md:top-0">
               <input ref={avatarInputRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} />
               <PageHeader
                    className="static"
                    crumbs={[{ label: t('nav.projects'), href: '/dashboard' }]}
                    title={
                         <span className="flex min-w-0 items-center gap-2">
                              {boardAvatar}
                              <input
                                   type="text"
                                   aria-label={t('board.boardTitle')}
                                   className="field-sizing-content max-w-[40vw] min-w-16 rounded-sm bg-transparent px-1 text-heading text-fg placeholder:text-fg-subtle hover:bg-bg-hover focus:bg-bg-hover focus:outline-none"
                                   placeholder={t('board.boardTitle')}
                                   value={boardTitle}
                                   onChange={onTitleChange}
                                   onBlur={onTitleBlur}
                                   onKeyDown={handleTitleKeyDown}
                              />
                         </span>
                    }
                    titleAddon={
                         <SegmentedControl
                              aria-label={t('board.viewMode', 'Widok')}
                              className="hidden sm:inline-flex"
                              value={viewMode}
                              onChange={onViewModeChange}
                              options={[
                                   { value: 'columns', label: t('board.boardView'), icon: <LayoutGrid strokeWidth={1.75} /> },
                                   { value: 'list', label: t('board.listView'), icon: <List strokeWidth={1.75} /> },
                              ]}
                         />
                    }
                    actions={
                         <>
                              {canManageMembers && (
                                   <MembersDropdown boardId={boardId} currentUserId={currentUserId} isOpen={membersOpen} onToggle={handleMembersToggle} onClose={handleMembersClose} />
                              )}
                              <Menu as="div" className="relative">
                                   <MenuButton
                                        aria-label={t('board.moreActions', 'Więcej akcji')}
                                        title={t('board.moreActions', 'Więcej akcji')}
                                        className="inline-flex size-control items-center justify-center rounded-md text-fg-muted transition-colors hover:bg-bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-accent"
                                   >
                                        <MoreHorizontal className="size-4" strokeWidth={1.75} />
                                   </MenuButton>
                                   <MenuItems
                                        anchor="bottom end"
                                        className="z-50 mt-1 w-52 rounded-lg bg-bg-raised py-1 shadow-overlay focus:outline-none"
                                   >
                                        <MenuItem>
                                             {({ focus }) => (
                                                  <button type="button" onClick={onOpenNotes} className={menuItemClass(focus)}>
                                                       <FileText strokeWidth={1.75} />
                                                       {t('board.notes')}
                                                  </button>
                                             )}
                                        </MenuItem>
                                        <MenuItem>
                                             {({ focus }) => (
                                                  <button type="button" onClick={() => router.push(`/board/${boardId}/docs`)} className={menuItemClass(focus)}>
                                                       <BookOpen strokeWidth={1.75} />
                                                       {t('docs.title', 'Dokumenty')}
                                                  </button>
                                             )}
                                        </MenuItem>
                                        {canManageApiTokens && (
                                             <MenuItem>
                                                  {({ focus }) => (
                                                       <button type="button" onClick={() => setKeyDialogOpen(true)} className={menuItemClass(focus)}>
                                                            <Hash strokeWidth={1.75} />
                                                            <span className="flex-1">{t('board.taskKey')}</span>
                                                            {boardKey && <span className="font-mono text-caption text-fg-subtle">{boardKey}</span>}
                                                       </button>
                                                  )}
                                             </MenuItem>
                                        )}
                                        {canManageApiTokens && onOpenApiTokens && (
                                             <MenuItem>
                                                  {({ focus }) => (
                                                       <button type="button" onClick={onOpenApiTokens} className={menuItemClass(focus)}>
                                                            <Code strokeWidth={1.75} />
                                                            {t('board.api')}
                                                       </button>
                                                  )}
                                             </MenuItem>
                                        )}
                                   </MenuItems>
                              </Menu>
                         </>
                    }
                    primaryAction={
                         <Button size="md" leadingIcon={<Plus />} onClick={onAddColumn}>
                              <span className="hidden sm:inline">{t('board.addColumn')}</span>
                         </Button>
                    }
               />

               <div className="flex h-11 items-center gap-2 border-b border-border-subtle bg-bg-app px-4 md:px-6">
                    <Input
                         size="sm"
                         type="search"
                         wrapperClassName="w-full max-w-64"
                         aria-label={t('board.searchTasks')}
                         placeholder={t('board.searchTasks')}
                         value={searchTerm}
                         onChange={handleSearchInputChange}
                         leadingIcon={<Search />}
                         trailing={
                              searchTerm ? (
                                   <IconButton aria-label={t('common.clearFilters')} size="sm" className="-mr-1.5 size-5" icon={<X />} onClick={() => onSearchChange('')} />
                              ) : undefined
                         }
                    />
                    <FilterDropdown
                         isOpen={filterOpen}
                         onToggle={handleFilterToggle}
                         onClose={handleFilterClose}
                         priorities={priorities}
                         filterPriority={filterPriority}
                         onFilterPriorityChange={onFilterPriorityChange}
                         assignees={assignees}
                         filterAssignee={filterAssignee}
                         onFilterAssigneeChange={onFilterAssigneeChange}
                         filterType={filterType ?? 'all'}
                         onFilterTypeChange={onFilterTypeChange}
                    />
                    <Button
                         variant="ghost"
                         size="sm"
                         aria-pressed={!!showSubtasks}
                         leadingIcon={<CornerDownRight />}
                         onClick={() => onShowSubtasksChange?.(!showSubtasks)}
                         className={showSubtasks ? 'bg-bg-active text-fg' : undefined}
                    >
                         <span className="hidden sm:inline">{showSubtasks ? t('board.hideSubtasks') : t('board.showSubtasks')}</span>
                    </Button>
                    {hasActiveFilters && <Badge tone="accent">{t('board.filtersActive', 'Filtry aktywne')}</Badge>}
               </div>
               {canManageApiTokens && <BoardKeyDialog open={keyDialogOpen} onClose={() => setKeyDialogOpen(false)} boardId={boardId} currentKey={boardKey} />}
          </div>
     );
};

export default BoardHeader;
