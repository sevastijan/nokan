'use client';

import { useState, useEffect, forwardRef, useImperativeHandle } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown, Plus, Trash2 } from 'lucide-react';
import { BoardTemplate } from '@/app/types/globalTypes';
import { getBoardTemplates, deleteBoardTemplate } from '@/app/lib/api';
import { TemplateSelectorProps } from '@/app/types/globalTypes';

const TemplateSelector = forwardRef<{ refreshTemplates: () => void }, TemplateSelectorProps>(({ selectedTemplate, onTemplateSelect, onCreateTemplate, disabled = false, refreshTrigger = 0 }, ref) => {
     const { t } = useTranslation();
     const [isOpen, setIsOpen] = useState(false);
     const [templates, setTemplates] = useState<BoardTemplate[]>([]);
     const [loading, setLoading] = useState(true);
     const [error, setError] = useState<string | null>(null);

     const loadTemplates = async () => {
          try {
               setLoading(true);
               setError(null);
               const fetchedTemplates = await getBoardTemplates();
               setTemplates(fetchedTemplates);
          } catch (err) {
               console.error('Error loading templates:', err);
               setError(t('templates.couldNotLoad'));
          } finally {
               setLoading(false);
          }
     };

     useImperativeHandle(ref, () => ({
          refreshTemplates: loadTemplates,
     }));

     useEffect(() => {
          loadTemplates();
     }, [refreshTrigger]);

     const handleDeleteTemplate = async (templateId: string, e: React.MouseEvent) => {
          e.stopPropagation();
          if (!confirm(t('templates.confirmDelete'))) return;
          try {
               await deleteBoardTemplate(templateId);
               await loadTemplates();
               if (selectedTemplate?.id === templateId) {
                    onTemplateSelect?.(null);
               }
          } catch (err) {
               console.error('Error deleting template:', err);
               setError(t('templates.deleteFailed'));
          }
     };

     return (
          <div className="relative">
               <label className="block text-sm font-medium mb-1.5 text-fg-muted">{t('templates.boardTemplate')}</label>
               <button
                    onClick={() => setIsOpen(!isOpen)}
                    disabled={disabled || loading}
                    className="w-full bg-bg-app/50 text-fg border border-border/50 rounded-lg p-3 text-sm flex items-center justify-between hover:bg-bg-hover/60 transition-colors disabled:opacity-50"
               >
                    <div className="flex flex-col items-start">
                         <span className="font-medium">{loading ? t('templates.loading') : error ? t('templates.error') : selectedTemplate?.name || t('templates.selectTemplate')}</span>
                         {selectedTemplate && !error && <span className="text-xs text-fg-muted mt-1">{selectedTemplate.description}</span>}
                    </div>
                    <ChevronDown size={16} className={`transform transition-transform text-fg-muted ${isOpen ? 'rotate-180' : ''}`} />
               </button>

               {error && <div className="mt-1 text-danger text-xs text-center">{error}</div>}

               <AnimatePresence>
                    {isOpen && !loading && !error && (
                         <motion.div
                              initial={{ opacity: 0, y: -10 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -10 }}
                              transition={{ duration: 0.2 }}
                              className="absolute z-50 w-full mt-1 bg-bg-app/95 border border-border/50 rounded-lg shadow-xl max-h-60 overflow-y-auto"
                         >
                              <button
                                   onClick={() => {
                                        onCreateTemplate?.();
                                        setIsOpen(false);
                                   }}
                                   className="w-full p-3 text-left hover:bg-bg-hover/60 transition-colors border-b border-border/30 flex items-center gap-2 text-accent-text"
                              >
                                   <Plus size={16} />
                                   <div>
                                        <div className="font-medium">{t('templates.createNew')}</div>
                                        <div className="text-xs text-fg-subtle">{t('templates.customizeLayout')}</div>
                                   </div>
                              </button>

                              {templates.map((template) => (
                                   <div
                                        key={template.id}
                                        className={`p-3 hover:bg-bg-hover/60 transition-colors cursor-pointer flex items-center justify-between ${
                                             selectedTemplate?.id === template.id ? 'bg-accent/10' : ''
                                        }`}
                                        onClick={() => {
                                             onTemplateSelect?.(template);
                                             setIsOpen(false);
                                        }}
                                   >
                                        <div className="flex-1">
                                             <div className="font-medium flex items-center gap-2">
                                                  {template.name}
                                                  {!template.is_custom && <span className="text-xs bg-accent/20 text-accent-text px-2 py-0.5 rounded">{t('templates.default')}</span>}
                                             </div>
                                             <div className="text-xs text-fg-muted mt-1">{template.description}</div>
                                             <div className="text-xs text-fg-subtle mt-1">{t('templates.columns', { columns: template.template_columns.map((c) => c.title).join(', ') || t('common.none') })}</div>
                                        </div>
                                        {template.is_custom && (
                                             <button onClick={(e) => handleDeleteTemplate(template.id, e)} className="ml-2 p-1 text-danger hover:text-danger hover:bg-red-600/20 rounded transition-colors">
                                                  <Trash2 size={14} />
                                             </button>
                                        )}
                                   </div>
                              ))}
                              {templates.length === 0 && <div className="p-3 text-fg-subtle text-center">{t('templates.noTemplates')}</div>}
                         </motion.div>
                    )}
               </AnimatePresence>
          </div>
     );
});

TemplateSelector.displayName = 'TemplateSelector';
export default TemplateSelector;
