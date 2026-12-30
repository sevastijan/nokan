'use client';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Dialog as HeadlessDialog, DialogPanel, Transition, TransitionChild } from '@headlessui/react';
import { signOut, useSession } from 'next-auth/react';
import { useTranslation } from 'react-i18next';
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { BookOpen, Briefcase, FileText, Building2, Calendar, ChevronDown, Download, GitBranch, GripVertical, Hash, LayoutDashboard, LogOut, Menu, Plus, Send, Settings, X } from 'lucide-react';
import {
     useDeleteNotificationMutation,
     useGetBoardAvatarsQuery,
     useGetFavoriteBoardsQuery,
     useGetMyBoardsQuery,
     useGetNotificationsQuery,
     useGetUserChannelsQuery,
     useGetUserRoleQuery,
     useMarkNotificationReadMutation,
     useReorderFavoriteBoardsMutation,
} from '@/app/store/apiSlice';
import { useDisplayUser } from '@/app/hooks/useDisplayUser';
import { useChat } from '@/app/context/ChatContext';
import { getUserDisplayAvatar, getUserDisplayName } from '@/app/components/Chat/utils';
import OnlineIndicator from '@/app/components/Chat/OnlineIndicator';
import CreateChannelModal from '@/app/components/Chat/ChannelList/CreateChannelModal';
import NotificationDropdown from '@/app/components/Notifications/NotificationDropdown';
import LanguageSwitcher from '@/app/components/LanguageSwitcher';
import { Avatar, IconButton, ThemeToggle } from '@/components/ui';
import { NavGroupLabel, NavItem, ProjectAvatar } from './nav-item';
import { taskPath } from '@/lib/task-url';
import { MAC_APP_DOWNLOAD_PAGE, showsMacAppShortcut } from '@/lib/mac-app';
import { useMacApp } from '@/app/hooks/useMacApp';
import { useGetOutreachAccessQuery, useGetOutreachWorkspacesQuery } from '@/app/store/outreachApi';
import { plural } from '@/app/components/Outreach/sendChecklist';
import { useGetInvoicingAccessQuery } from '@/app/store/invoicingApi';

/** A pinned board shown in the "Projekty" group. */
interface SidebarBoard {
     id: string;
     title: string;
}

/**
 * Pinned board row that can be reordered by dragging its handle.
 *
 * @param props.board - Board to show.
 * @param props.active - Whether the board is the current page.
 * @param props.avatarUrl - Board logo.
 * @param props.onNavigate - Called after navigation (closes the mobile drawer).
 */
function SortableBoardItem({ board, active, avatarUrl, onNavigate }: { board: SidebarBoard; active: boolean; avatarUrl?: string | null; onNavigate: () => void }) {
     const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: board.id });

     return (
          <div
               ref={setNodeRef}
               style={{ transform: CSS.Translate.toString(transform), transition, opacity: isDragging ? 0.5 : 1, zIndex: isDragging ? 10 : undefined }}
          >
               <NavItem
                    href={`/board/${board.id}`}
                    label={board.title}
                    active={active}
                    leading={<ProjectAvatar title={board.title} src={avatarUrl} />}
                    onClick={(event) => (isDragging ? event.preventDefault() : onNavigate())}
                    trailing={
                         <span
                              ref={setActivatorNodeRef}
                              aria-label="Przeciągnij, aby zmienić kolejność"
                              className="shrink-0 cursor-grab touch-none text-fg-subtle opacity-0 transition-opacity group-hover/nav:opacity-100 active:cursor-grabbing"
                              {...attributes}
                              {...listeners}
                              onClick={(event) => event.preventDefault()}
                         >
                              <GripVertical className="size-3.5" strokeWidth={1.75} />
                         </span>
                    }
               />
          </div>
     );
}

/**
 * App sidebar (240px) from the design system. Replaces the old Navbar: main navigation, CRM,
 * pinned projects, channels and direct messages, and the profile row with settings at the bottom.
 * On mobile it collapses to a top bar with a drawer.
 */
export default function Sidebar() {
     const { t } = useTranslation();
     const { data: session } = useSession();
     const router = useRouter();
     const pathname = usePathname();

     const { displayAvatar, displayName, currentUser } = useDisplayUser();
     const userEmail = session?.user?.email ?? '';
     const { selectChannel, openMiniChat, onlineUserIds } = useChat();

     const { data: userRole } = useGetUserRoleQuery(userEmail, { skip: !userEmail });
     const { data: notifications = [], refetch: refetchNotifications } = useGetNotificationsQuery(currentUser?.id ?? '', { skip: !currentUser?.id });
     const [markNotificationRead] = useMarkNotificationReadMutation();
     const [deleteNotification] = useDeleteNotificationMutation();
     const { data: boards } = useGetMyBoardsQuery(currentUser?.id ?? '', { skip: !currentUser?.id });
     const { data: channels = [] } = useGetUserChannelsQuery(currentUser?.id ?? '', { skip: !currentUser?.id, pollingInterval: 10000 });

     // Pinned boards keep a local order while dragging so the list does not jump back.
     const { data: favBoardsFromApi = [] } = useGetFavoriteBoardsQuery(currentUser?.id ?? '', { skip: !currentUser?.id });
     const [reorderFavorites] = useReorderFavoriteBoardsMutation();
     const isDraggingRef = useRef(false);
     const favIds = useMemo(() => favBoardsFromApi.map((b) => b.id).join(','), [favBoardsFromApi]);
     const [favoriteBoards, setFavoriteBoards] = useState(favBoardsFromApi);
     const localFavIdsRef = useRef('');
     if (favIds !== localFavIdsRef.current && !isDraggingRef.current) {
          localFavIdsRef.current = favIds;
          setFavoriteBoards(favBoardsFromApi);
     }
     const favBoardIds = useMemo(() => favoriteBoards.map((b) => b.id), [favoriteBoards]);
     const { data: boardAvatars = {} } = useGetBoardAvatarsQuery(favBoardIds, { skip: favBoardIds.length === 0 });
     const dndSensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

     const handleFavoriteDragEnd = useCallback(
          (event: DragEndEvent) => {
               isDraggingRef.current = false;
               const { active, over } = event;
               if (!over || active.id === over.id || !currentUser?.id) return;
               const oldIndex = favoriteBoards.findIndex((b) => b.id === active.id);
               const newIndex = favoriteBoards.findIndex((b) => b.id === over.id);
               if (oldIndex === -1 || newIndex === -1) return;
               const newOrder = arrayMove(favoriteBoards, oldIndex, newIndex);
               setFavoriteBoards(newOrder);
               reorderFavorites({ userId: currentUser.id, boardIds: newOrder.map((b) => b.id) });
          },
          [favoriteBoards, currentUser?.id, reorderFavorites],
     );

     const { data: outreachAccess } = useGetOutreachAccessQuery(undefined, { skip: !session?.user });
     // Replies waiting in all mailing spaces of the user, refreshed as often as the mailboxes are read
     const { data: outreachSpaces = [] } = useGetOutreachWorkspacesQuery(undefined, { skip: !outreachAccess?.allowed, pollingInterval: 5 * 60 * 1000 });
     const waitingReplies = outreachSpaces.reduce((sum, space) => sum + (space.reply_count ?? 0), 0);
     const { data: invoicingAccess } = useGetInvoicingAccessQuery(undefined, { skip: !session?.user });
     const [drawerOpen, setDrawerOpen] = useState(false);
     const [crmExpanded, setCrmExpanded] = useState(false);
     const [createModalMode, setCreateModalMode] = useState<'dm' | 'group' | null>(null);
     const macApp = useMacApp();

     useEffect(() => {
          if (pathname.startsWith('/crm')) setCrmExpanded(true);
     }, [pathname]);

     if (!session?.user) return null;

     const isOwner = userRole === 'OWNER';
     const isActive = (href: string) => pathname === href || pathname.startsWith(href + '/');
     const isSettingsActive = isActive('/settings');
     const showMacAppShortcut = showsMacAppShortcut({ ...macApp, hasSettings: isOwner });
     const closeDrawer = () => setDrawerOpen(false);

     const groupChannels = channels.filter((ch) => ch.type === 'group');
     const dmChannels = channels.filter((ch) => ch.type === 'dm');

     const refreshAfter = (action: () => Promise<unknown>) => async () => {
          await action();
          refetchNotifications();
     };
     const notificationDropdown = (
          <NotificationDropdown
               notifications={notifications}
               boards={boards}
               onMarkRead={(id) => refreshAfter(() => markNotificationRead({ id }))()}
               onMarkAllRead={refreshAfter(async () => {
                    for (const n of notifications.filter((item) => !item.read)) await markNotificationRead({ id: n.id });
               })}
               onDelete={(id) => refreshAfter(() => deleteNotification({ id }))()}
               onNavigate={(boardId, taskId) => {
                    router.push(taskPath(boardId, taskId));
                    closeDrawer();
               }}
               onOpenLink={(path) => {
                    router.push(path);
                    closeDrawer();
               }}
          />
     );

     const content = (
          <div className="flex h-full flex-col">
               <div className="flex h-topbar shrink-0 items-center justify-between px-4">
                    <Link href="/dashboard" onClick={closeDrawer} aria-label="Nokan, Pulpit" className="rounded-md focus-visible:outline-2 focus-visible:outline-accent">
                         {/* eslint-disable-next-line @next/next/no-img-element -- static SVG logo */}
                         <img src="/logo.svg" alt="" className="size-7" />
                    </Link>
                    <div className="hidden md:block">{notificationDropdown}</div>
               </div>

               <nav aria-label="Nawigacja główna" className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pb-2">
                    <div className="flex flex-col gap-px">
                         <NavItem href="/dashboard" label={t('nav.dashboard')} icon={LayoutDashboard} active={isActive('/dashboard')} onClick={closeDrawer} />
                         <NavItem href="/calendar" label={t('nav.calendar')} icon={Calendar} active={isActive('/calendar')} onClick={closeDrawer} />
                         {isOwner && (
                              <>
                                   <NavItem
                                        label="CRM"
                                        icon={Briefcase}
                                        active={!crmExpanded && pathname.startsWith('/crm')}
                                        onClick={() => setCrmExpanded((value) => !value)}
                                        trailing={<ChevronDown className={`size-4 text-fg-subtle transition-transform ${crmExpanded ? 'rotate-180' : ''}`} strokeWidth={1.75} />}
                                   />
                                   {crmExpanded && (
                                        <div className="ml-4 flex flex-col gap-px">
                                             <NavItem href="/crm/dashboard" label={t('crm.dashboard')} icon={LayoutDashboard} active={isActive('/crm/dashboard')} onClick={closeDrawer} />
                                             <NavItem href="/crm/pipeline" label="Pipeline" icon={GitBranch} active={isActive('/crm/pipeline')} onClick={closeDrawer} />
                                             <NavItem href="/crm/companies" label={t('crm.companies')} icon={Building2} active={isActive('/crm/companies')} onClick={closeDrawer} />
                                        </div>
                                   )}
                                   <NavItem href="/docs" label={t('nav.docs')} icon={BookOpen} active={isActive('/docs')} onClick={closeDrawer} />
                              </>
                         )}
                         {outreachAccess?.allowed && <NavItem href="/outreach" label="Mailing" icon={Send} active={isActive('/outreach')} count={waitingReplies} countLabel={`${waitingReplies} ${plural(waitingReplies, 'odpowiedź', 'odpowiedzi', 'odpowiedzi')} do obsłużenia`} onClick={closeDrawer} />}
                         {invoicingAccess?.allowed && <NavItem href="/invoices" label="Faktury" icon={FileText} active={isActive('/invoices')} onClick={closeDrawer} />}
                    </div>

                    {favoriteBoards.length > 0 && (
                         <>
                              <NavGroupLabel>{t('nav.projects')}</NavGroupLabel>
                              <DndContext sensors={dndSensors} collisionDetection={closestCenter} onDragStart={() => (isDraggingRef.current = true)} onDragEnd={handleFavoriteDragEnd}>
                                   <SortableContext items={favBoardIds} strategy={verticalListSortingStrategy}>
                                        <div className="flex flex-col gap-px">
                                             {favoriteBoards.map((board) => (
                                                  <SortableBoardItem
                                                       key={board.id}
                                                       board={board}
                                                       active={pathname === `/board/${board.id}`}
                                                       avatarUrl={boardAvatars[board.id] || null}
                                                       onNavigate={closeDrawer}
                                                  />
                                             ))}
                                        </div>
                                   </SortableContext>
                              </DndContext>
                         </>
                    )}

                    <NavGroupLabel action={<IconButton aria-label={t('nav.newChannel')} size="sm" className="size-5" icon={<Plus />} onClick={() => setCreateModalMode('group')} />}>
                         {t('nav.channels')}
                    </NavGroupLabel>
                    {groupChannels.length === 0 ? (
                         <p className="px-2 text-caption text-fg-subtle">{t('nav.noChannels')}</p>
                    ) : (
                         <div className="flex flex-col gap-px">
                              {groupChannels.map((ch) => (
                                   <NavItem
                                        key={ch.id}
                                        label={ch.name || t('common.noName')}
                                        icon={Hash}
                                        unread={(ch.unread_count || 0) > 0}
                                        onClick={(event) => {
                                             event.preventDefault();
                                             selectChannel(ch.id);
                                             router.push(`/chat?channel=${ch.id}`);
                                             closeDrawer();
                                        }}
                                   />
                              ))}
                         </div>
                    )}

                    <NavGroupLabel action={<IconButton aria-label={t('nav.newMessage')} size="sm" className="size-5" icon={<Plus />} onClick={() => setCreateModalMode('dm')} />}>
                         {t('nav.messages')}
                    </NavGroupLabel>
                    {dmChannels.length === 0 ? (
                         <p className="px-2 text-caption text-fg-subtle">{t('nav.noMessages')}</p>
                    ) : (
                         <div className="flex flex-col gap-px">
                              {dmChannels.map((ch) => {
                                   const other = ch.members?.find((m) => m.user_id !== currentUser?.id);
                                   const name = getUserDisplayName(other?.user);
                                   const isOnline = other?.user_id ? onlineUserIds.includes(other.user_id) : false;
                                   return (
                                        <NavItem
                                             key={ch.id}
                                             label={name}
                                             unread={(ch.unread_count || 0) > 0}
                                             leading={
                                                  <span className="relative shrink-0">
                                                       <Avatar name={name} src={getUserDisplayAvatar(other?.user)} size="sm" className="ring-0" />
                                                       <OnlineIndicator isOnline={isOnline} className="absolute -right-0.5 -bottom-0.5" />
                                                  </span>
                                             }
                                             onClick={(event) => {
                                                  event.preventDefault();
                                                  openMiniChat(ch.id);
                                                  closeDrawer();
                                             }}
                                        />
                                   );
                              })}
                         </div>
                    )}
               </nav>

               <div className="shrink-0 border-t border-border-subtle p-2">
                    <div className="flex items-center gap-1">
                         <NavItem
                              href="/profile"
                              label={displayName}
                              active={isActive('/profile')}
                              onClick={closeDrawer}
                              leading={<Avatar name={displayName} src={displayAvatar} size="md" className="ring-0" />}
                              className="h-9 flex-1"
                         />
                         {isOwner && (
                              <Link
                                   href="/settings"
                                   onClick={closeDrawer}
                                   aria-label={t('nav.settings')}
                                   title={t('nav.settings')}
                                   aria-current={isSettingsActive ? 'page' : undefined}
                                   className={`inline-flex size-control-sm shrink-0 items-center justify-center rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-accent ${
                                        isSettingsActive ? 'bg-bg-active text-accent-text' : 'text-fg-muted hover:bg-bg-hover hover:text-fg'
                                   }`}
                              >
                                   <Settings className="size-4" strokeWidth={1.75} />
                              </Link>
                         )}
                    </div>
                    <div className="mt-1 flex items-center gap-1 px-1">
                         <LanguageSwitcher />
                         <div className="flex-1" />
                         {showMacAppShortcut && (
                              <Link
                                   href={MAC_APP_DOWNLOAD_PAGE}
                                   onClick={closeDrawer}
                                   aria-label={t('macApp.download')}
                                   title={t('macApp.download')}
                                   className="inline-flex size-control-sm shrink-0 items-center justify-center rounded-md text-fg-muted transition-colors hover:bg-bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-accent"
                              >
                                   <Download className="size-4" strokeWidth={1.75} />
                              </Link>
                         )}
                         <ThemeToggle />
                         <IconButton aria-label={t('nav.signOut')} size="sm" icon={<LogOut />} className="hover:text-danger" onClick={() => signOut({ callbackUrl: '/', redirect: true })} />
                    </div>
               </div>
          </div>
     );

     return (
          <>
               {/* Mobile top bar */}
               <div className="fixed inset-x-0 top-0 z-50 flex h-11 items-center justify-between border-b border-border-subtle bg-bg-surface px-4 md:hidden">
                    <Link href="/dashboard" aria-label="Nokan, Pulpit">
                         {/* eslint-disable-next-line @next/next/no-img-element -- static SVG logo */}
                         <img src="/logo.svg" alt="" className="size-6" />
                    </Link>
                    <div className="flex items-center gap-1">
                         {notificationDropdown}
                         <IconButton aria-label={t('nav.openSidebar')} icon={<Menu />} onClick={() => setDrawerOpen(true)} />
                    </div>
               </div>

               {/* Desktop sidebar */}
               <aside className="fixed top-0 left-0 z-30 hidden h-full w-sidebar flex-col border-r border-border-subtle bg-bg-surface md:flex">{content}</aside>

               {/* Mobile drawer */}
               <Transition show={drawerOpen} as={Fragment}>
                    <HeadlessDialog as="div" className="relative z-50 md:hidden" onClose={setDrawerOpen}>
                         <TransitionChild as={Fragment} enter="ease-out duration-200" enterFrom="opacity-0" enterTo="opacity-100" leave="ease-in duration-150" leaveFrom="opacity-100" leaveTo="opacity-0">
                              <div className="fixed inset-0 bg-overlay" />
                         </TransitionChild>
                         <TransitionChild
                              as={Fragment}
                              enter="transform transition ease-out duration-200"
                              enterFrom="-translate-x-full"
                              enterTo="translate-x-0"
                              leave="transform transition ease-in duration-150"
                              leaveFrom="translate-x-0"
                              leaveTo="-translate-x-full"
                         >
                              <DialogPanel className="fixed inset-y-0 left-0 w-72 border-r border-border-subtle bg-bg-surface shadow-overlay focus:outline-none">
                                   <IconButton aria-label={t('nav.closeSidebar')} icon={<X />} onClick={closeDrawer} className="absolute top-2.5 right-2 z-10" />
                                   {content}
                              </DialogPanel>
                         </TransitionChild>
                    </HeadlessDialog>
               </Transition>

               {createModalMode && <CreateChannelModal initialMode={createModalMode} onClose={() => setCreateModalMode(null)} />}
          </>
     );
}
