import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { SaveIcon, TriangleAlertIcon, XIcon } from 'lucide-react';

interface UnsavedChangesModalProps {
     isOpen: boolean;
     onClose: () => void;
     onConfirmExit: () => void;
     onSaveAndExit: () => void;
     isSaving: boolean;
}

export const UnsavedChangesModal = ({ isOpen, onClose, onConfirmExit, onSaveAndExit, isSaving }: UnsavedChangesModalProps) => {
     const { t } = useTranslation();
     if (!isOpen) return null;

     return (
          <AnimatePresence>
               <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="fixed inset-0 bg-black/60 backdrop-blur-md flex items-center justify-center z-[70] p-4"
                    onClick={onClose}
               >
                    <motion.div
                         initial={{ scale: 0.95, opacity: 0, y: 10 }}
                         animate={{ scale: 1, opacity: 1, y: 0 }}
                         exit={{ scale: 0.95, opacity: 0, y: 10 }}
                         transition={{ type: 'spring', damping: 25, stiffness: 300 }}
                         className="bg-bg-raised rounded-2xl p-6 max-w-md w-full shadow-2xl shadow-black/40 border border-amber-500/30"
                         onClick={(e) => e.stopPropagation()}
                    >
                         <div className="flex items-start gap-4 mb-5">
                              <div className="p-3 rounded-xl bg-amber-500/15">
                                   <TriangleAlertIcon className="w-6 h-6 text-warning" />
                              </div>
                              <div className="flex-1 min-w-0 pt-1">
                                   <h3 className="text-lg font-semibold text-fg mb-1">{t('task.unsavedChanges')}</h3>
                                   <p className="text-fg-muted text-sm leading-relaxed">
                                        {t('task.unsavedModalMessage')}
                                   </p>
                              </div>
                         </div>
                         <div className="flex flex-col-reverse sm:flex-row justify-end gap-3">
                              <motion.button
                                   whileHover={{ scale: 1.02 }}
                                   whileTap={{ scale: 0.98 }}
                                   onClick={onConfirmExit}
                                   className="flex items-center justify-center gap-2 px-4 py-2.5 text-fg-muted bg-bg-active/50 border border-border-control/50 rounded-lg hover:bg-bg-hover hover:border-border-control transition-all duration-200 text-sm font-medium"
                              >
                                   <XIcon className="w-4 h-4" />
                                   {t('task.exitWithoutSaving')}
                              </motion.button>
                              <motion.button
                                   whileHover={{ scale: 1.02 }}
                                   whileTap={{ scale: 0.98 }}
                                   onClick={onSaveAndExit}
                                   disabled={isSaving}
                                   className="flex items-center justify-center gap-2 px-4 py-2.5 text-fg bg-gradient-to-r from-accent to-accent hover:from-accent hover:to-accent rounded-lg transition-all duration-200 text-sm font-medium shadow-lg shadow-accent/25 disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                   {isSaving ? (
                                        <>
                                             <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none">
                                                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                                  <path
                                                       className="opacity-75"
                                                       fill="currentColor"
                                                       d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                                                  />
                                             </svg>
                                             {t('task.saving')}
                                        </>
                                   ) : (
                                        <>
                                             <SaveIcon className="w-4 h-4" />
                                             {t('task.saveAndExit')}
                                        </>
                                   )}
                              </motion.button>
                         </div>
                    </motion.div>
               </motion.div>
          </AnimatePresence>
     );
};
