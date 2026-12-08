'use client';

import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { Calendar, Check } from 'lucide-react';
import Avatar from '@/app/components/Avatar/Avatar';
import { getPriorityStyleConfig } from '@/app/utils/helpers';
import type { UserTask } from '@/app/store/endpoints/taskEndpoints';
import { taskPath } from '@/lib/task-url';

interface UserTaskItemProps {
     task: UserTask;
     onToggleComplete: (taskId: string, completed: boolean) => void;
}

export const UserTaskItem = ({ task, onToggleComplete }: UserTaskItemProps) => {
     const { t } = useTranslation();
     const router = useRouter();

     const priorityStyle = task.priority_info ? getPriorityStyleConfig(task.priority_info.label) : null;

     const isOverdue = task.due_date && !task.completed && new Date(task.due_date) < new Date();

     const formatDueDate = (date: string) => {
          const d = new Date(date);
          const now = new Date();
          const diffDays = Math.ceil((d.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));

          if (diffDays === 0) return t('common.today');
          if (diffDays === 1) return t('common.tomorrow');
          if (diffDays === -1) return t('common.yesterday');
          if (diffDays < -1) return t('common.daysAgo', { count: Math.abs(diffDays) });
          if (diffDays <= 7) return t('common.inDays', { count: diffDays });

          return d.toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' });
     };

     const handleClick = () => {
          router.push(taskPath(task.board_id, task.key || task.id));
     };

     const visibleCollaborators = task.collaborators.slice(0, 3);
     const overflowCount = task.collaborators.length - 3;

     return (
          <motion.div
               layout
               initial={{ opacity: 0, y: 12 }}
               animate={{ opacity: 1, y: 0 }}
               exit={{ opacity: 0, y: -8 }}
               className="group relative cursor-pointer bg-bg-raised/60 border border-border/50 rounded-xl hover:bg-bg-hover/90 hover:border-border-control/50 transition-all duration-200 overflow-hidden"
               onClick={handleClick}
          >
               {/* Priority color bar */}
               <div className="absolute left-0 top-0 bottom-0 w-0.75 rounded-l-xl" style={{ backgroundColor: priorityStyle?.dotColor || '#475569' }} />

               <div className="flex items-center gap-4 py-3 pl-5 pr-4">
                    {/* Completion toggle */}
                    <button
                         onClick={(e) => {
                              e.stopPropagation();
                              onToggleComplete(task.id, !task.completed);
                         }}
                         className={`shrink-0 w-5 h-5 rounded-md border-2 flex items-center justify-center transition-all duration-200 cursor-pointer ${
                              task.completed ? 'bg-emerald-500/20 border-emerald-500 text-accent-text' : 'border-border-control hover:border-border-control text-transparent hover:text-fg-subtle'
                         }`}
                         aria-label={task.completed ? t('userTasks.markIncomplete') : t('userTasks.markComplete')}
                    >
                         <Check className="w-3 h-3" />
                    </button>

                    {/* Title */}
                    <div className="flex-1 min-w-0">
                         <p className={`text-sm font-medium truncate ${task.completed ? 'text-fg-subtle line-through' : 'text-fg'}`}>{task.title}</p>
                    </div>

                    {/* Board badge */}
                    <span className="hidden sm:inline-flex shrink-0 items-center px-2 py-0.5 rounded-md bg-bg-active/50 border border-border-control/30 text-xs text-fg-muted max-w-35 truncate">
                         {task.board_title}
                    </span>

                    {/* Due date */}
                    {task.due_date && (
                         <span className={`hidden md:inline-flex shrink-0 items-center gap-1 text-xs ${isOverdue ? 'text-danger' : 'text-fg-muted'}`}>
                              <Calendar className="w-3 h-3" />
                              {formatDueDate(task.due_date)}
                         </span>
                    )}

                    {/* Priority badge */}
                    {task.priority_info && (
                         <span
                              className={`hidden lg:inline-flex shrink-0 items-center gap-1 text-xs px-2 py-0.5 rounded-md border ${priorityStyle?.bgColor} ${priorityStyle?.textColor} ${priorityStyle?.borderColor}`}
                         >
                              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: priorityStyle?.dotColor }} />
                              {task.priority_info.label}
                         </span>
                    )}

                    {/* Collaborator avatars */}
                    {visibleCollaborators.length > 0 && (
                         <div className="hidden lg:flex items-center -space-x-1.5 shrink-0">
                              {visibleCollaborators.map((collab) => (
                                   <Avatar key={collab.id} src={collab.custom_image || collab.image || undefined} alt={collab.custom_name || collab.name} size={24} className="ring-2 ring-bg-raised" />
                              ))}
                              {overflowCount > 0 && (
                                   <div className="w-6 h-6 rounded-full bg-bg-active border-2 border-border-subtle flex items-center justify-center text-caption text-fg-muted font-medium">
                                        +{overflowCount}
                                   </div>
                              )}
                         </div>
                    )}
               </div>
          </motion.div>
     );
};
