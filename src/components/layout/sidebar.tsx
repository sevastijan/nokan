'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { motion } from 'framer-motion';
import { signOut, useSession } from 'next-auth/react';
import { useTheme } from 'next-themes';
import { useTranslation } from 'react-i18next';
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Plus } from 'lucide-react';
import {
     useDeleteNotificationMutation,
     useGetFavoriteBoardsQuery,
     useGetMyBoardsQuery,
     useGetNotificationsQuery,
     useGetUserChannelsQuery,
     useMarkNotificationReadMutation,
     useReorderFavoriteBoardsMutation,
} from '@/app/store/apiSlice';
import { useGetOutreachWorkspacesQuery } from '@/app/store/outreachApi';
import { useAppBadge } from '@/app/hooks/useAppBadge';
import { useDisplayUser } from '@/app/hooks/useDisplayUser';
import { useMacApp } from '@/app/hooks/useMacApp';
import { useOptimisticPath, type OptimisticPath } from '@/app/hooks/useOptimisticPath';
import { useNavAccess } from '@/app/hooks/useNavAccess';
import { useTodayQueue } from '@/app/hooks/useTodayQueue';
import NotificationDropdown from '@/app/components/Notifications/NotificationDropdown';
import { BoardAvatar } from '@/app/components/Board/BoardAvatar';
import { QuickAddDialog } from '@/app/components/QuickAdd/QuickAddDialog';
import { Avatar } from '@/components/ui';
import { MAC_APP_DOWNLOAD_PAGE, showsMacAppShortcut } from '@/lib/mac-app';
import { getNavEntries, isNavActive, isUnder, type NavId } from '@/lib/navigation';
import { taskPath } from '@/lib/task-url';
import { cn } from '@/lib/utils';
import { NavIcon } from './nav-icons';
import { MARKER_TRANSITION, NavItem } from './nav-item';

/** A pinned board shown under "Projekty". */
interface SidebarBoard {
     id: string;
     title: string;
}

/**
 * Pinned board row that can be reordered by dragging its handle.
 *
 * @param props.board - Board to show.
 * @param props.active - Whether the board is the current page.
 * @param props.onNavigate - Marks the board as current at the click.
 */
function SortableBoardItem({ board, active, onNavigate }: { board: SidebarBoard; active: boolean; onNavigate: OptimisticPath['onNavigate'] }) {
     const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: board.id });
     return (
          <div ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition, opacity: isDragging ? 0.5 : 1, zIndex: isDragging ? 10 : undefined }}>
               <NavItem
                    href={`/board/${board.id}`}
                    label={board.title}
                    name={board.title}
                    leading={<BoardAvatar boardId={board.id} title={board.title} />}
                    active={active}
                    className="h-8"
                    marker="nav-project"
                    onClick={(event) => {
                         if (isDragging) event.preventDefault();
                         onNavigate(event, `/board/${board.id}`);
                    }}
                    trailing={
                         <span
                              ref={setActivatorNodeRef}
                              aria-label="Przeciągnij, aby zmienić kolejność"
                              className="shrink-0 cursor-grab touch-none text-fg-subtle opacity-0 max-[1199px]:hidden transition-opacity group-hover/nav:opacity-100 focus-visible:opacity-100 active:cursor-grabbing"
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
 * Pinned boards with drag and drop ordering.
 *
 * @param props.userId - Signed-in user.
 * @param props.pathname - Current path.
 * @param props.onNavigate - Marks a board as current at the click.
 */
function PinnedBoards({ userId, pathname, onNavigate }: { userId?: string; pathname: string; onNavigate: OptimisticPath['onNavigate'] }) {
     const { t } = useTranslation();
     // Pinned boards keep a local order while dragging so the list does not jump back.
     const { data: fromApi = [] } = useGetFavoriteBoardsQuery(userId ?? '', { skip: !userId });
     const [reorder] = useReorderFavoriteBoardsMutation();
     const isDraggingRef = useRef(false);
     const apiIds = useMemo(() => fromApi.map((b) => b.id + b.title).join(','), [fromApi]);
     const [boards, setBoards] = useState(fromApi);
     const localIdsRef = useRef('');
     if (apiIds !== localIdsRef.current && !isDraggingRef.current) {
          localIdsRef.current = apiIds;
          setBoards(fromApi);
     }
     const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

     const handleDragEnd = useCallback(
          ({ active, over }: DragEndEvent) => {
               isDraggingRef.current = false;
               if (!over || active.id === over.id || !userId) return;
               const from = boards.findIndex((b) => b.id === active.id);
               const to = boards.findIndex((b) => b.id === over.id);
               if (from === -1 || to === -1) return;
               const next = arrayMove(boards, from, to);
               setBoards(next);
               reorder({ userId, boardIds: next.map((b) => b.id) });
          },
          [boards, userId, reorder],
     );

     if (boards.length === 0) return null;
     return (
          <div>
               <h2 className="px-2.5 pt-[22px] pb-1.5 text-small text-fg-muted max-[1199px]:sr-only">{t('nav.projects')}</h2>
               <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={() => (isDraggingRef.current = true)} onDragEnd={handleDragEnd}>
                    <SortableContext items={boards.map((b) => b.id)} strategy={verticalListSortingStrategy}>
                         <div className="flex flex-col gap-0.5">
                              {boards.map((board) => (
                                   <SortableBoardItem key={board.id} board={board} active={isUnder(pathname, `/board/${board.id}`)} onNavigate={onNavigate} />
                              ))}
                         </div>
                    </SortableContext>
               </DndContext>
          </div>
     );
}

/** Row of the account menu. */
const MENU_ROW = 'flex h-10 w-full cursor-pointer items-center rounded-md px-3 text-left text-body text-fg data-focus:bg-bg-hover';

/** Account menu: profile, settings, theme, language, Mac app and signing out. */
function AccountMenu() {
     const { t, i18n } = useTranslation();
     const { displayAvatar, displayName } = useDisplayUser();
     const { isOwner } = useNavAccess();
     const { theme, setTheme } = useTheme();
     const macApp = useMacApp();
     const polish = i18n.language?.startsWith('pl');
     const themes = [
          { id: 'system', label: 'Jak w systemie' },
          { id: 'light', label: 'Jasny' },
          { id: 'dark', label: 'Ciemny' },
     ];

     return (
          <Menu>
               <MenuButton className="flex h-10 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg px-2 text-left font-medium text-fg-muted hover:bg-bg-chrome-hover hover:text-fg max-[1199px]:justify-center max-[1199px]:px-0">
                    <Avatar name={displayName} src={displayAvatar} size="md" className="ring-0" />
                    <span className="min-w-0 truncate max-[1199px]:sr-only">{displayName}</span>
               </MenuButton>
               <MenuItems anchor={{ to: 'top start', gap: 8, padding: 12 }} className="z-50 w-60 rounded-lg bg-bg-surface p-1.5 shadow-overlay focus:outline-none">
                    <MenuItem>
                         <Link href="/profile" className={MENU_ROW}>
                              {t('nav.profile')}
                         </Link>
                    </MenuItem>
                    {isOwner && (
                         <MenuItem>
                              <Link href="/settings" className={MENU_ROW}>
                                   {t('nav.settings')}
                              </Link>
                         </MenuItem>
                    )}
                    {showsMacAppShortcut({ ...macApp, hasSettings: isOwner }) && (
                         <MenuItem>
                              <Link href={MAC_APP_DOWNLOAD_PAGE} className={MENU_ROW}>
                                   {t('macApp.download')}
                              </Link>
                         </MenuItem>
                    )}
                    <MenuItem>
                         <button type="button" className={MENU_ROW} onClick={() => i18n.changeLanguage(polish ? 'en' : 'pl')}>
                              {polish ? 'English' : 'Polski'}
                         </button>
                    </MenuItem>
                    <div className="my-1.5 border-t border-border-subtle" />
                    <div className="px-3 pt-1 pb-1.5 text-small text-fg-muted">Wygląd</div>
                    {themes.map((item) => (
                         <MenuItem key={item.id}>
                              <button type="button" aria-pressed={theme === item.id} className={cn(MENU_ROW, 'h-9 justify-between', theme === item.id && 'font-semibold')} onClick={() => setTheme(item.id)}>
                                   {item.label}
                                   {theme === item.id && <span aria-hidden className="size-2 rounded-full bg-fg" />}
                              </button>
                         </MenuItem>
                    ))}
                    <div className="my-1.5 border-t border-border-subtle" />
                    <MenuItem>
                         <button type="button" className={MENU_ROW} onClick={() => signOut({ callbackUrl: '/', redirect: true })}>
                              {t('nav.signOut')}
                         </button>
                    </MenuItem>
               </MenuItems>
          </Menu>
     );
}

/** Bell with the list of notifications, connected to the store. */
export function NotificationBell() {
     const router = useRouter();
     const { currentUser } = useDisplayUser();
     const userId = currentUser?.id;
     const { data: notifications = [], refetch } = useGetNotificationsQuery(userId ?? '', { skip: !userId });
     const { data: boards } = useGetMyBoardsQuery(userId ?? '', { skip: !userId });
     const [markRead] = useMarkNotificationReadMutation();
     const [remove] = useDeleteNotificationMutation();

     return (
          <NotificationDropdown
               notifications={notifications}
               boards={boards}
               onMarkRead={async (id) => {
                    await markRead({ id });
                    refetch();
               }}
               onMarkAllRead={async () => {
                    for (const n of notifications.filter((item) => !item.read)) await markRead({ id: n.id });
                    refetch();
               }}
               onDelete={async (id) => {
                    await remove({ id });
                    refetch();
               }}
               onNavigate={(boardId, taskId) => router.push(taskPath(boardId, taskId))}
               onOpenLink={(path) => router.push(path)}
          />
     );
}

/** Tabs of the phone bar; the rest is reached from "Szukaj". */
const PHONE_TABS: ReadonlyArray<NavId> = ['dashboard', 'leads', 'boards'];

/**
 * Navigation of Nokan: a menu on the left (icons only below 1200px) and a floating bar at the
 * bottom of phones, within reach of the thumb.
 */
export default function Sidebar() {
     const { t } = useTranslation();
     const { data: session } = useSession();
     const { path: pathname, onNavigate } = useOptimisticPath();
     const { currentUser } = useDisplayUser();
     const access = useNavAccess();
     const { counts, loading } = useTodayQueue();
     const [adding, setAdding] = useState(false);
     useAppBadge(loading ? undefined : counts.lead);

     const { data: channels = [] } = useGetUserChannelsQuery(currentUser?.id ?? '', { skip: !currentUser?.id, pollingInterval: 10000 });
     const unreadChannels = channels.filter((ch) => (ch.unread_count || 0) > 0).length;
     // Replies waiting in all mailing spaces of the user, refreshed as often as the mailboxes are read
     const { data: spaces = [] } = useGetOutreachWorkspacesQuery(undefined, { skip: !access.mailing, pollingInterval: 5 * 60 * 1000 });
     const replies = spaces.reduce((sum, space) => sum + (space.reply_count ?? 0), 0);

     if (!session?.user) return null;

     const entries = getNavEntries(access);
     const badge: Partial<Record<NavId, number>> = { dashboard: counts.all, leads: counts.lead, chat: unreadChannels, mailing: replies };

     return (
          <>
               <aside className="fixed inset-y-0 left-0 z-30 hidden w-sidebar flex-col px-3 pt-4 pb-3 md:flex">
                    <div className="mb-3.5 flex h-10 items-center justify-between pr-0 pl-2 max-[1199px]:justify-center max-[1199px]:pl-0">
                         <Link href="/dashboard" aria-label="Nokan, Dziś" className="rounded-md">
                              {/* eslint-disable-next-line @next/next/no-img-element -- static SVG logo */}
                              <img src="/logo.svg" alt="" className="size-7" />
                         </Link>
                         <button type="button" onClick={() => setAdding(true)} aria-label={t('nav.add')} title={t('nav.add')} className="grid size-8 cursor-pointer place-items-center rounded-full text-fg-muted hover:bg-bg-chrome-hover hover:text-fg max-[1199px]:hidden">
                              <Plus className="size-[18px]" strokeWidth={1.8} />
                         </button>
                    </div>
                    <nav aria-label={t('nav.main')} className="flex min-h-0 flex-1 flex-col overflow-y-auto scrollbar-none">
                         <div className="flex flex-col gap-0.5">
                              {entries.map((entry) => (
                                   <NavItem
                                        key={entry.id}
                                        href={entry.href}
                                        label={t(`nav.${entry.id}`)}
                                        name={t(`nav.${entry.id}`)}
                                        leading={<NavIcon name={entry.id} className="shrink-0" />}
                                        active={isNavActive(entry, pathname)}
                                        marker="nav-tab"
                                        onClick={(event) => onNavigate(event, entry.href)}
                                        count={badge[entry.id]}
                                        countLabel={badge[entry.id] ? `${badge[entry.id]} czeka` : undefined}
                                   />
                              ))}
                              <NavItem href="/search" label={t('nav.search')} name={t('nav.search')} leading={<NavIcon name="search" className="shrink-0" />} active={isUnder(pathname, '/search')} marker="nav-tab" onClick={(event) => onNavigate(event, '/search')} />
                         </div>
                         <PinnedBoards userId={currentUser?.id} pathname={pathname} onNavigate={onNavigate} />
                    </nav>
                    <div className="flex items-center gap-1 pt-2 max-[1199px]:flex-col">
                         <AccountMenu />
                         <NotificationBell />
                    </div>
               </aside>

               <div className="nk-tabbar pointer-events-none fixed inset-x-3 bottom-[calc(12px+env(safe-area-inset-bottom)*0.6)] z-30 flex items-center gap-2.5 md:hidden">
                    <nav aria-label={t('nav.main')} className="pointer-events-auto grid h-[62px] flex-1 auto-cols-fr grid-flow-col rounded-full border border-border bg-bg-surface px-1.5 shadow-drag">
                         {entries
                              .filter((entry) => PHONE_TABS.includes(entry.id))
                              .map((entry) => (
                                   <PhoneTab key={entry.id} href={entry.href} icon={entry.id} label={t(`nav.${entry.id}`)} active={isNavActive(entry, pathname)} count={badge[entry.id]} onNavigate={onNavigate} />
                              ))}
                         <PhoneTab href="/search" icon="search" label={t('nav.search')} active={!entries.some((entry) => PHONE_TABS.includes(entry.id) && isNavActive(entry, pathname))} count={unreadChannels || undefined} onNavigate={onNavigate} />
                    </nav>
                    <button type="button" onClick={() => setAdding(true)} aria-label={t('nav.add')} className="pointer-events-auto grid size-[62px] shrink-0 cursor-pointer place-items-center rounded-full bg-fg text-bg-surface shadow-drag">
                         <Plus className="size-6" strokeWidth={2} />
                    </button>
               </div>

               <QuickAddDialog open={adding} onClose={() => setAdding(false)} />
          </>
     );
}

/**
 * Tab of the phone bar.
 *
 * @param props.href - Target.
 * @param props.icon - Icon name.
 * @param props.label - Label under the icon.
 * @param props.active - Whether it is the current tab.
 * @param props.count - Number of waiting things.
 * @param props.onNavigate - Marks the tab as current at the click.
 */
function PhoneTab({ href, icon, label, active, count, onNavigate }: { href: string; icon: NavId | 'search'; label: string; active: boolean; count?: number; onNavigate: OptimisticPath['onNavigate'] }) {
     return (
          <Link href={href} prefetch onClick={(event) => onNavigate(event, href)} aria-current={active ? 'page' : undefined} className={cn('relative isolate flex transition-colors flex-col items-center justify-center gap-0.5 text-[12px] leading-4', active ? 'font-semibold text-fg' : 'font-medium text-fg-muted')}>
               {active && <motion.span aria-hidden layoutId="phone-tab" transition={MARKER_TRANSITION} className="absolute inset-x-0 inset-y-1.5 -z-10 bg-bg-hover" style={{ borderRadius: 25 }} />}
               <span className="relative">
                    <NavIcon name={icon} width={22} height={22} />
                    {!!count && (
                         <span className="absolute -top-1.5 left-3.5 min-w-[18px] rounded-full bg-accent px-1 text-center text-[11px] leading-[18px] font-semibold text-accent-fg tabular-nums">
                              {count > 99 ? '99+' : count}
                              <span className="sr-only"> czeka</span>
                         </span>
                    )}
               </span>
               {label}
          </Link>
     );
}
