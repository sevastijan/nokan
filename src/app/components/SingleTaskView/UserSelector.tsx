'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { CheckIcon, ChevronDownIcon, PlusIcon, XIcon } from 'lucide-react';
import Avatar from '../Avatar/Avatar';
import { UserSelectorProps } from '@/app/types/globalTypes';

const UserSelector = ({ selectedUsers, availableUsers, onUsersChange, label }: UserSelectorProps) => {
     const { t } = useTranslation();
     const resolvedLabel = label ?? t('taskMeta.assigned');
     const [isOpen, setIsOpen] = useState(false);
     const selectRef = useRef<HTMLDivElement>(null);

     const toggleOpen = () => setIsOpen((prev) => !prev);

     useEffect(() => {
          if (!isOpen) return;
          const handleClickOutside = (e: MouseEvent) => {
               if (selectRef.current && !selectRef.current.contains(e.target as Node)) {
                    setIsOpen(false);
               }
          };
          const handleEsc = (e: KeyboardEvent) => {
               if (e.key === 'Escape') setIsOpen(false);
          };
          document.addEventListener('mousedown', handleClickOutside);
          document.addEventListener('keydown', handleEsc);
          return () => {
               document.removeEventListener('mousedown', handleClickOutside);
               document.removeEventListener('keydown', handleEsc);
          };
     }, [isOpen]);

     const handleToggleUser = useCallback(
          (userId: string) => {
               const currentIds = selectedUsers.map((u) => u.id);
               const newIds = currentIds.includes(userId) ? currentIds.filter((id) => id !== userId) : [...currentIds, userId];
               onUsersChange(newIds);
          },
          [selectedUsers, onUsersChange],
     );

     const handleRemoveUser = useCallback(
          (userId: string, e: React.MouseEvent) => {
               e.stopPropagation();
               const newIds = selectedUsers.filter((u) => u.id !== userId).map((u) => u.id);
               onUsersChange(newIds);
          },
          [selectedUsers, onUsersChange],
     );

     const isSelected = (userId: string) => selectedUsers.some((u) => u.id === userId);
     const getDisplayName = (user: { name?: string | null; custom_name?: string | null }) => user.custom_name || user.name || 'Unknown User';
     const getDisplayAvatar = (user: { image?: string | null; custom_image?: string | null }) => user.custom_image || user.image || '';

     return (
          <div className="relative w-full" ref={selectRef}>
               {resolvedLabel && <span className="block text-sm font-medium text-fg-muted mb-2">{resolvedLabel}</span>}

               <div
                    role="button"
                    tabIndex={0}
                    className={`
                         relative w-full min-h-[42px] bg-bg-active/50 border rounded-lg px-3 py-2
                         text-left cursor-pointer transition-all duration-200
                         focus:outline-none focus:ring-2 focus:ring-border-control/50
                         ${isOpen ? 'ring-2 ring-border-control/50 border-border-control/50 bg-bg-active/70' : 'border-border-control/50 hover:border-border-control'}
                    `}
                    aria-haspopup="listbox"
                    aria-expanded={isOpen}
                    onClick={toggleOpen}
                    onKeyDown={(e) => {
                         if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              toggleOpen();
                         }
                    }}
               >
                    <div className="flex items-center justify-between gap-2">
                         {selectedUsers.length === 0 ? (
                              <span className="text-fg-subtle text-sm flex items-center gap-2">
                                   <PlusIcon className="w-4 h-4" />
                                   {t('taskMeta.selectPeople')}
                              </span>
                         ) : (
                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                   <div className="flex items-center -space-x-2">
                                        {selectedUsers.slice(0, 4).map((user, idx) => (
                                             <div key={user.id} style={{ zIndex: 4 - idx }}>
                                                  <Avatar
                                                       src={getDisplayAvatar(user)}
                                                       alt={getDisplayName(user)}
                                                       size={26}
                                                       className="border-2 border-border"
                                                  />
                                             </div>
                                        ))}
                                        {selectedUsers.length > 4 && (
                                             <div className="w-[26px] h-[26px] rounded-full bg-bg-active border-2 border-border flex items-center justify-center text-caption text-fg-muted font-medium">
                                                  +{selectedUsers.length - 4}
                                             </div>
                                        )}
                                   </div>
                                   <div className="flex flex-col min-w-0">
                                        {selectedUsers.length === 1 ? (
                                             <span className="text-sm text-fg truncate">{getDisplayName(selectedUsers[0])}</span>
                                        ) : (
                                             <span className="text-sm text-fg-muted">{selectedUsers.length} {t('taskMeta.people')}</span>
                                        )}
                                   </div>
                              </div>
                         )}
                         <motion.div animate={{ rotate: isOpen ? 180 : 0 }} transition={{ duration: 0.2 }} className="shrink-0">
                              <ChevronDownIcon className="w-4 h-4 text-fg-muted" />
                         </motion.div>
                    </div>
               </div>

               <AnimatePresence>
                    {isOpen && (
                         <motion.div
                              className="absolute z-50 mt-2 w-full bg-bg-raised border border-border rounded-lg shadow-xl shadow-black/30 overflow-hidden"
                              initial={{ opacity: 0, y: -5 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -5 }}
                              transition={{ duration: 0.15 }}
                         >
                              {/* Selected users section */}
                              {selectedUsers.length > 0 && (
                                   <div className="p-2 border-b border-border/50">
                                        <div className="text-xs text-fg-subtle mb-2 px-1">{t('taskMeta.assigned')} ({selectedUsers.length})</div>
                                        <div className="flex flex-wrap gap-1">
                                             {selectedUsers.map((user) => (
                                                  <span
                                                       key={user.id}
                                                       className="inline-flex items-center gap-1 bg-bg-active px-2 py-1 rounded text-xs text-fg-muted"
                                                  >
                                                       <Avatar src={getDisplayAvatar(user)} alt={getDisplayName(user)} size={16} />
                                                       <span className="truncate max-w-[100px]">{getDisplayName(user)}</span>
                                                       <button
                                                            type="button"
                                                            onClick={(e) => handleRemoveUser(user.id, e)}
                                                            className="text-fg-subtle hover:text-danger transition-colors"
                                                       >
                                                            <XIcon className="w-3 h-3" />
                                                       </button>
                                                  </span>
                                             ))}
                                        </div>
                                   </div>
                              )}

                              {/* Available users list */}
                              <ul className="max-h-48 overflow-auto" role="listbox">
                                   {availableUsers.length === 0 ? (
                                        <li className="px-4 py-3 text-fg-subtle text-sm text-center">{t('taskMeta.noUsers')}</li>
                                   ) : (
                                        availableUsers.map((user) => {
                                             const selected = isSelected(user.id);
                                             return (
                                                  <li
                                                       key={user.id}
                                                       className={`
                                                            px-3 py-2 cursor-pointer flex items-center gap-2.5 transition-colors
                                                            ${selected ? 'bg-bg-active/50' : 'hover:bg-bg-hover/30'}
                                                       `}
                                                       onClick={() => handleToggleUser(user.id)}
                                                       role="option"
                                                       aria-selected={selected}
                                                  >
                                                       <div
                                                            className={`
                                                                 w-4 h-4 rounded flex items-center justify-center shrink-0
                                                                 ${selected ? 'bg-accent' : 'border border-border-control'}
                                                            `}
                                                       >
                                                            {selected && <CheckIcon className="w-3 h-3 text-fg" />}
                                                       </div>
                                                       <Avatar src={getDisplayAvatar(user)} alt={getDisplayName(user)} size={24} />
                                                       <div className="flex flex-col min-w-0 flex-1">
                                                            <span className={`text-sm truncate ${selected ? 'text-fg' : 'text-fg-muted'}`}>
                                                                 {getDisplayName(user)}
                                                            </span>
                                                            <span className="text-fg-subtle text-xs truncate">{user.email}</span>
                                                       </div>
                                                  </li>
                                             );
                                        })
                                   )}
                              </ul>
                         </motion.div>
                    )}
               </AnimatePresence>
          </div>
     );
};

export default UserSelector;
