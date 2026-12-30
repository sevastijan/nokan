'use client';

import { useState, Fragment, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Menu, MenuButton, MenuItems, MenuItem, Transition } from '@headlessui/react';
import { motion, AnimatePresence } from 'framer-motion';
import { appPath } from '@/lib/appPath';
import { Bell, Check, CheckCheck, Trash2, ExternalLink, BellOff, AtSign, Inbox } from 'lucide-react';

export interface Notification {
     id: string;
     user_id: string;
     type: string;
     message: string;
     board_id?: string;
     task_id?: string;
     /** Path inside the app the notification opens, when it is not about a task. */
     link?: string | null;
     read: boolean;
     created_at: string;
}

interface NotificationDropdownProps {
     notifications: Notification[];
     boards: { id: string; title: string }[] | undefined;
     onMarkRead: (id: string) => Promise<void>;
     onMarkAllRead: () => Promise<void>;
     onDelete: (id: string) => Promise<void>;
     onNavigate: (boardId: string, taskId: string) => void;
     /** Opens a path inside the app (notifications that carry a link, e.g. a mailing reply). */
     onOpenLink: (path: string) => void;
}

const NotificationDropdown = ({ notifications, boards, onMarkRead, onMarkAllRead, onDelete, onNavigate, onOpenLink }: NotificationDropdownProps) => {
     const { t } = useTranslation();
     const [showRead, setShowRead] = useState(false);

     const notificationTypeLabels: Record<string, { label: string; icon?: React.ReactNode }> = useMemo(
          () => ({
               mention: { label: t('notifications.mention'), icon: <AtSign className="w-3.5 h-3.5 text-accent-text inline mr-1" /> },
               task_assigned: { label: t('notifications.taskAssigned') },
               task_unassigned: { label: t('notifications.taskUnassigned') },
               status_changed: { label: t('notifications.statusChanged') },
               priority_changed: { label: t('notifications.priorityChanged') },
               new_comment: { label: t('notifications.newComment') },
               due_date_changed: { label: t('notifications.dueDateChanged') },
               collaborator_added: { label: t('notifications.collaboratorAdded') },
               collaborator_removed: { label: t('notifications.collaboratorRemoved') },
               outreach_reply: { label: t('notifications.outreachReply'), icon: <Inbox className="w-3.5 h-3.5 text-accent-text inline mr-1" /> },
               new_submission: { label: t('notifications.newSubmission'), icon: <Inbox className="w-3.5 h-3.5 text-accent-text inline mr-1" /> },
          }),
          [t],
     );

     const filteredNotifications = showRead ? notifications : notifications.filter((n) => !n.read);
     const unreadCount = notifications.filter((n) => !n.read).length;

     const getBoardName = (boardId: string) => boards?.find((b) => b.id === boardId)?.title || 'Unknown board';

     return (
          <Menu as="div" className="relative">
               <MenuButton aria-label={unreadCount > 0 ? `${t('notifications.title')}, ${unreadCount}` : t('notifications.title')} className="relative grid size-10 cursor-pointer place-items-center rounded-lg text-fg-muted transition-colors hover:bg-bg-chrome-hover hover:text-fg">
                    <Bell className="size-[18px]" strokeWidth={1.8} />
                    {unreadCount > 0 && (
                         <span aria-hidden className="absolute top-0.5 right-0 min-w-4 rounded-full bg-fg px-1 text-center text-caption font-semibold text-bg-surface tabular-nums">
                              {unreadCount > 99 ? '99+' : unreadCount}
                         </span>
                    )}
               </MenuButton>

               <Transition
                    as={Fragment}
                    enter="transition ease-out duration-150"
                    enterFrom="opacity-0 scale-95 translate-y-1"
                    enterTo="opacity-100 scale-100 translate-y-0"
                    leave="transition ease-in duration-100"
                    leaveFrom="opacity-100 scale-100 translate-y-0"
                    leaveTo="opacity-0 scale-95 translate-y-1"
               >
                    <MenuItems anchor={{ to: 'top start', gap: 8, padding: 12 }} className="z-50 w-96 max-w-[calc(100vw-24px)] overflow-hidden rounded-lg bg-bg-surface shadow-overlay focus:outline-none">
                         {/* Header */}
                         <div className="flex items-center justify-between px-4 py-3 border-b border-border/60">
                              <span className="font-semibold text-fg text-sm">{t('notifications.title')}</span>
                              <div className="flex items-center gap-2">
                                   {unreadCount > 0 && (
                                        <button
                                             onClick={onMarkAllRead}
                                             className="text-xs text-fg-muted hover:text-fg flex items-center gap-1 cursor-pointer transition-colors"
                                             title={t('notifications.markAll')}
                                        >
                                             <CheckCheck className="w-3.5 h-3.5" />
                                             <span>{t('notifications.markAll')}</span>
                                        </button>
                                   )}
                                   <span className="w-px h-3.5 bg-bg-active" />
                                   <button
                                        onClick={() => setShowRead(!showRead)}
                                        className="text-xs text-fg-muted hover:text-fg cursor-pointer transition-colors"
                                   >
                                        {showRead ? t('notifications.hideRead') : t('notifications.showAll')}
                                   </button>
                              </div>
                         </div>

                         {/* Notification list */}
                         <div className="max-h-96 overflow-y-auto scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent">
                              {filteredNotifications.length === 0 ? (
                                   <div className="flex flex-col items-center justify-center py-10 px-4 text-fg-subtle">
                                        <BellOff className="w-8 h-8 mb-2 opacity-50" />
                                        <span className="text-sm">{showRead ? t('notifications.noNotifications') : t('notifications.noUnread')}</span>
                                   </div>
                              ) : (
                                   <AnimatePresence mode="popLayout">
                                        {filteredNotifications.map((n: Notification, i: number) => (
                                             <MenuItem key={String(n.id)} as="div">
                                                  <motion.div
                                                       layout
                                                       initial={{ opacity: 0, y: 8 }}
                                                       animate={{ opacity: 1, y: 0 }}
                                                       exit={{ opacity: 0, y: -8, transition: { duration: 0.15 } }}
                                                       transition={{ type: 'spring', stiffness: 400, damping: 30, delay: i * 0.04 }}
                                                       className={`group flex gap-3 px-4 py-3 ${
                                                            n.read ? 'opacity-70' : ''
                                                       } data-[focus]:bg-bg-hover/60 hover:bg-bg-hover/60 cursor-pointer transition-colors`}
                                                       onClick={() => {
                                                            const path = appPath(n.link);
                                                            if (n.board_id && n.task_id) {
                                                                 onNavigate(n.board_id, n.task_id);
                                                            } else if (path) {
                                                                 onOpenLink(path);
                                                            }
                                                       }}
                                                  >
                                                       {/* Unread indicator */}
                                                       <div className="flex-shrink-0 pt-1.5">
                                                            <div className={`w-1.5 h-1.5 rounded-full ${n.read ? 'bg-transparent' : 'bg-accent'}`} />
                                                       </div>

                                                       {/* Content */}
                                                       <div className="flex-1 min-w-0">
                                                            <div className="flex items-center gap-2">
                                                                 <span className="font-medium text-sm text-fg truncate">
                                                                      {notificationTypeLabels[n.type]?.icon}
                                                                      {notificationTypeLabels[n.type]?.label || n.type || t('notifications.title')}
                                                                 </span>
                                                                 {n.board_id && (
                                                                      <span className="flex-shrink-0 bg-bg-active/30 px-1.5 py-0.5 rounded text-caption text-fg-muted border border-border-control/30">
                                                                           {getBoardName(n.board_id)}
                                                                      </span>
                                                                 )}
                                                                 {n.task_id && <ExternalLink className="flex-shrink-0 w-3 h-3 text-accent-text/70" />}
                                                            </div>
                                                            <p className="text-xs text-fg-muted mt-0.5 break-words line-clamp-2">{n.message}</p>
                                                            <span className="text-caption text-fg-subtle mt-1 block">
                                                                 {new Date(n.created_at).toLocaleString()}
                                                            </span>
                                                       </div>

                                                       {/* Actions */}
                                                       <div className="flex-shrink-0 flex items-start gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                                            {!n.read && (
                                                                 <button
                                                                      title={t('notifications.markAsRead')}
                                                                      onClick={(e) => {
                                                                           e.stopPropagation();
                                                                           if (n.id) onMarkRead(n.id);
                                                                      }}
                                                                      className="p-1 rounded-md text-accent-text hover:bg-bg-active transition-colors cursor-pointer"
                                                                 >
                                                                      <Check className="w-3.5 h-3.5" />
                                                                 </button>
                                                            )}
                                                            <button
                                                                 title={t('common.delete')}
                                                                 onClick={(e) => {
                                                                      e.stopPropagation();
                                                                      if (n.id) onDelete(n.id);
                                                                 }}
                                                                 className="p-1 rounded-md text-danger hover:bg-bg-active transition-colors cursor-pointer"
                                                            >
                                                                 <Trash2 className="w-3.5 h-3.5" />
                                                            </button>
                                                       </div>
                                                  </motion.div>
                                             </MenuItem>
                                        ))}
                                   </AnimatePresence>
                              )}
                         </div>
                    </MenuItems>
               </Transition>
          </Menu>
     );
};

export default NotificationDropdown;
