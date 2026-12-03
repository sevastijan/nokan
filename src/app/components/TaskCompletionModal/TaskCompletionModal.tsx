'use client';

import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'framer-motion';
import { FiCheck, FiX } from 'react-icons/fi';

interface TaskCompletionModalProps {
     isOpen: boolean;
     onClose: () => void;
     onConfirm: () => void;
     taskTitle: string;
}

const TaskCompletionModal = ({ isOpen, onClose, onConfirm, taskTitle }: TaskCompletionModalProps) => {
     const { t } = useTranslation();
     return (
          <AnimatePresence>
               {isOpen && (
                    <motion.div
                         initial={{ opacity: 0 }}
                         animate={{ opacity: 1 }}
                         exit={{ opacity: 0 }}
                         transition={{ duration: 0.2 }}
                         className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[100] p-4"
                         onClick={onClose}
                    >
                         <motion.div
                              initial={{ scale: 0.95, opacity: 0, y: 20 }}
                              animate={{ scale: 1, opacity: 1, y: 0 }}
                              exit={{ scale: 0.95, opacity: 0, y: 20 }}
                              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
                              onClick={(e) => e.stopPropagation()}
                              className="bg-gradient-to-b from-bg-surface to-bg-surface rounded-2xl shadow-2xl shadow-black/40 border border-border/50 max-w-md w-full overflow-hidden"
                         >
                              {/* Header */}
                              <div className="px-6 py-5 flex items-center justify-between">
                                   <div className="flex items-center gap-3">
                                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500/20 to-green-500/20 border border-emerald-500/30 flex items-center justify-center">
                                             <FiCheck className="w-5 h-5 text-accent-text" />
                                        </div>
                                        <div>
                                             <h3 className="text-lg font-semibold text-fg">{t('completion.markAsCompleted')}</h3>
                                             <p className="text-xs text-fg-subtle mt-0.5">{t('completion.movedToDone')}</p>
                                        </div>
                                   </div>
                                   <button onClick={onClose} className="p-2 rounded-xl hover:bg-bg-hover/60 transition-all duration-200 text-fg-subtle hover:text-fg-muted" aria-label={t('common.close')}>
                                        <FiX className="w-5 h-5" />
                                   </button>
                              </div>

                              {/* Body */}
                              <div className="px-6 pb-5">
                                   <div className="bg-bg-app/60 rounded-xl p-4 border border-border/50">
                                        <p className="text-sm text-fg-muted mb-1">{t('completion.taskLabel')}</p>
                                        <p className="text-fg font-medium truncate">{taskTitle || t('completion.untitledTask')}</p>
                                   </div>
                              </div>

                              {/* Footer */}
                              <div className="px-6 py-4 bg-bg-app/30 border-t border-border/50 flex items-center justify-end gap-3">
                                   <button
                                        onClick={onClose}
                                        className="px-4 py-2.5 text-sm font-medium text-fg-muted hover:text-fg hover:bg-bg-hover/50 rounded-xl transition-all duration-200"
                                   >
                                        {t('completion.leaveUnchanged')}
                                   </button>
                                   <button
                                        onClick={onConfirm}
                                        className="px-5 py-2.5 text-sm font-medium text-fg bg-gradient-to-r from-emerald-600 to-green-600 hover:from-emerald-500 hover:to-green-500 rounded-xl shadow-lg shadow-emerald-500/20 transition-all duration-200"
                                   >
                                        {t('completion.markComplete')}
                                   </button>
                              </div>
                         </motion.div>
                    </motion.div>
               )}
          </AnimatePresence>
     );
};

export default TaskCompletionModal;
