'use client';

import { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { CheckIcon, ChevronDownIcon, FlagIcon, PlusIcon, SquarePenIcon, Trash2Icon, XIcon } from 'lucide-react';
import { getPriorities, addPriority, updatePriority, deletePriority } from '@/app/lib/api';
import { PrioritySelectorProps, Priority } from '@/app/types/globalTypes';
import { useDropdownManager } from '@/app/hooks/useDropdownManager';

const PrioritySelector = ({ selectedPriority, onChange, onDropdownToggle, priorities: externalPriorities }: PrioritySelectorProps) => {
     const { t } = useTranslation();
     const dropdownId = useMemo(() => `priority-selector-${Math.random().toString(36).substr(2, 9)}`, []);
     const { isOpen, toggle, close } = useDropdownManager(dropdownId);

     const [priorities, setPriorities] = useState<Priority[]>(externalPriorities || []);
     const [loading, setLoading] = useState<boolean>(!externalPriorities);

     const [isAddingNew, setIsAddingNew] = useState<boolean>(false);
     const [editingId, setEditingId] = useState<string | null>(null);
     const [formData, setFormData] = useState<{ label: string; color: string }>({
          label: '',
          color: '#10b981',
     });
     const [operationLoading, setOperationLoading] = useState<boolean>(false);

     useEffect(() => {
          if (externalPriorities) {
               setPriorities(externalPriorities);
               setLoading(false);
          } else {
               const load = async () => {
                    try {
                         const fetched = await getPriorities();
                         setPriorities(fetched);
                    } catch (err) {
                         console.error('Error loading priorities:', err);
                         setPriorities([
                              { id: 'low', label: 'Low', color: '#10b981' },
                              { id: 'medium', label: 'Medium', color: '#eab308' },
                              { id: 'high', label: 'High', color: '#ef4444' },
                              { id: 'urgent', label: 'Urgent', color: '#dc2626' },
                         ]);
                    } finally {
                         setLoading(false);
                    }
               };
               load();
          }
     }, [externalPriorities]);

     useEffect(() => {
          if (!isOpen) {
               setIsAddingNew(false);
               setEditingId(null);
               setFormData({ label: '', color: '#10b981' });
          }
          onDropdownToggle?.(isOpen);
     }, [isOpen, onDropdownToggle]);

     const selectedObj = useMemo<Priority | null>(() => {
          if (!selectedPriority) return null;
          return priorities.find((p) => p.id === selectedPriority) || null;
     }, [selectedPriority, priorities]);

     const handleSelect = (p: Priority) => {
          onChange(p.id);
          close();
     };

     const handleClear = () => {
          onChange(null);
          close();
     };

     const handleStartAdd = () => {
          setIsAddingNew(true);
          setEditingId(null);
          setFormData({ label: '', color: '#10b981' });
     };

     const handleStartEdit = (p: Priority) => {
          setEditingId(p.id);
          setIsAddingNew(false);
          setFormData({ label: p.label, color: p.color });
     };

     const handleCancel = () => {
          setIsAddingNew(false);
          setEditingId(null);
          setFormData({ label: '', color: '#10b981' });
     };

     const handleSave = async () => {
          if (!formData.label.trim()) return;
          setOperationLoading(true);
          try {
               if (isAddingNew) {
                    const newP = await addPriority(formData.label.trim(), formData.color);
                    setPriorities((prev) => [...prev, newP]);
               } else if (editingId) {
                    const upd = await updatePriority(editingId, formData.label.trim(), formData.color);
                    setPriorities((prev) => prev.map((p) => (p.id === editingId ? upd : p)));
                    if (selectedPriority === editingId) {
                         onChange(editingId);
                    }
               }
               handleCancel();
          } catch (err) {
               console.error('Error saving priority:', err);
               alert(t('priority.saveError') + (err instanceof Error ? err.message : String(err)));
          } finally {
               setOperationLoading(false);
          }
     };

     const handleDelete = async (id: string) => {
          if (!confirm(t('priority.deleteConfirm'))) return;
          setOperationLoading(true);
          try {
               await deletePriority(id);
               setPriorities((prev) => prev.filter((p) => p.id !== id));
               if (selectedPriority === id) {
                    onChange(null);
               }
          } catch (err: unknown) {
               console.error('Error deleting priority:', err);
               const msg = err instanceof Error ? err.message : String(err);
               if (msg.includes('being used')) {
                    alert(t('priority.cannotDelete'));
               } else {
                    alert(t('priority.deleteError') + msg);
               }
          } finally {
               setOperationLoading(false);
          }
     };

     if (loading) {
          return (
               <div className="relative">
                    <div className="w-full min-h-[46px] p-3 bg-bg-active/50 border border-border-control/50 rounded-lg text-fg-subtle text-sm flex items-center gap-2">
                         <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none">
                              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                         </svg>
                         {t('common.loading')}
                    </div>
               </div>
          );
     }

     return (
          <div className="relative w-full">
               <button
                    type="button"
                    onClick={toggle}
                    className={`
                         w-full flex items-center justify-between px-3 py-2 min-h-[46px]
                         bg-bg-active/50 border rounded-lg text-fg
                         transition-all duration-200
                         ${isOpen ? 'border-accent/50 ring-2 ring-accent/50 bg-bg-active/70' : 'border-border-control/50 hover:border-border-control'}
                    `}
               >
                    <div className="flex items-center gap-2.5 truncate">
                         {selectedObj ? (
                              <>
                                   <div className="w-3 h-3 rounded-full shadow-md" style={{ backgroundColor: selectedObj.color, boxShadow: `0 0 8px ${selectedObj.color}40` }} />
                                   <span className="truncate text-sm font-medium">{selectedObj.label}</span>
                              </>
                         ) : (
                              <>
                                   <FlagIcon className="w-3.5 h-3.5 text-fg-subtle" />
                                   <span className="text-fg-subtle truncate text-sm">{t('priority.selectPriority')}</span>
                              </>
                         )}
                    </div>
                    <ChevronDownIcon className={`w-3.5 h-3.5 text-fg-muted transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
               </button>

               <AnimatePresence>
                    {isOpen && (
                         <motion.div
                              initial={{ opacity: 0, y: -5, scale: 0.98 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              exit={{ opacity: 0, y: -5, scale: 0.98 }}
                              transition={{ duration: 0.15 }}
                              className="absolute z-50 mt-2 w-full bg-bg-raised backdrop-blur-xl border border-border/50 rounded-xl shadow-2xl shadow-black/40 max-h-60 overflow-y-auto thin-scrollbar"
                         >
                              <button
                                   type="button"
                                   onClick={handleClear}
                                   className={`
                                        w-full flex items-center gap-2.5 px-3 py-2.5 text-left
                                        transition-all duration-150
                                        ${selectedObj === null ? 'bg-bg-active/50' : 'hover:bg-bg-hover/50'}
                                   `}
                              >
                                   <XIcon className="w-3.5 h-3.5 text-fg-muted" />
                                   <span className="text-fg-muted text-sm">{t('priority.noPriority')}</span>
                              </button>

                              <div className="h-px bg-gradient-to-r from-transparent via-bg-raised/50 to-transparent my-1" />

                              {priorities.length === 0 && <div className="px-3 py-2 text-fg-muted text-sm text-center">{t('priority.noPrioritiesAvailable')}</div>}

                              {priorities.map((p) => {
                                   const isSel = selectedObj?.id === p.id;
                                   const editing = editingId === p.id;

                                   return (
                                        <div key={p.id} className="relative group">
                                             {editing ? (
                                                  <div className="p-3 bg-bg-active border-b border-border-control">
                                                       <input
                                                            type="text"
                                                            value={formData.label}
                                                            onChange={(e) => setFormData((f) => ({ ...f, label: e.target.value }))}
                                                            className="w-full mb-2 px-2 py-1 bg-bg-active border border-border-control rounded text-fg text-sm"
                                                            placeholder={t('priority.name')}
                                                            disabled={operationLoading}
                                                       />
                                                       <div className="flex items-center gap-2 mb-2">
                                                            <input
                                                                 type="color"
                                                                 value={formData.color}
                                                                 onChange={(e) => setFormData((f) => ({ ...f, color: e.target.value }))}
                                                                 className="w-8 h-8 rounded border border-border-control"
                                                                 disabled={operationLoading}
                                                            />
                                                            <FlagIcon className="w-4 h-4" style={{ color: formData.color }} />
                                                       </div>
                                                       <div className="flex gap-2">
                                                            <button
                                                                 onClick={handleSave}
                                                                 disabled={!formData.label.trim() || operationLoading}
                                                                 className="flex items-center gap-1 px-2 py-1 bg-green-600 hover:bg-green-700 disabled:bg-green-800 disabled:opacity-50 text-white text-xs rounded"
                                                            >
                                                                 <CheckIcon className="w-3 h-3" />
                                                                 {t('priority.save')}
                                                            </button>
                                                            <button
                                                                 onClick={handleCancel}
                                                                 disabled={operationLoading}
                                                                 className="flex items-center gap-1 px-2 py-1 bg-bg-active hover:bg-border-control disabled:opacity-50 text-fg text-xs rounded"
                                                            >
                                                                 <XIcon className="w-3 h-3" />
                                                                 {t('priority.cancel')}
                                                            </button>
                                                       </div>
                                                  </div>
                                             ) : (
                                                  <div className="flex items-center border-b border-border-control last:border-b-0">
                                                       <button
                                                            type="button"
                                                            onClick={() => handleSelect(p)}
                                                            className={`
                          w-full flex items-center gap-2 px-3 py-2 text-left 
                          hover:bg-bg-hover transition-colors duration-150
                          ${isSel ? 'bg-accent/30' : ''}
                        `}
                                                       >
                                                            <FlagIcon className="w-4 h-4" style={{ color: p.color }} />
                                                            <span className="text-fg truncate">{p.label}</span>
                                                       </button>
                                                       <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity p-2">
                                                            <button
                                                                 onClick={(e) => {
                                                                      e.stopPropagation();
                                                                      handleStartEdit(p);
                                                                 }}
                                                                 disabled={operationLoading}
                                                                 className="p-1 text-accent-text hover:text-accent-text disabled:opacity-50"
                                                            >
                                                                 <SquarePenIcon className="w-3 h-3" />
                                                            </button>
                                                            <button
                                                                 onClick={(e) => {
                                                                      e.stopPropagation();
                                                                      handleDelete(p.id);
                                                                 }}
                                                                 disabled={operationLoading}
                                                                 className="p-1 text-danger hover:text-danger disabled:opacity-50"
                                                            >
                                                                 <Trash2Icon className="w-3 h-3" />
                                                            </button>
                                                       </div>
                                                  </div>
                                             )}
                                        </div>
                                   );
                              })}

                              {isAddingNew ? (
                                   <div className="p-3 bg-bg-active border-t border-border-control">
                                        <input
                                             type="text"
                                             value={formData.label}
                                             onChange={(e) => setFormData((f) => ({ ...f, label: e.target.value }))}
                                             className="w-full mb-2 px-2 py-1 bg-bg-active border border-border-control rounded text-fg text-sm"
                                             placeholder={t('priority.newPriorityName')}
                                             disabled={operationLoading}
                                        />
                                        <div className="flex items-center gap-2 mb-2">
                                             <input
                                                  type="color"
                                                  value={formData.color}
                                                  onChange={(e) => setFormData((f) => ({ ...f, color: e.target.value }))}
                                                  className="w-8 h-8 rounded border border-border-control"
                                                  disabled={operationLoading}
                                             />
                                             <FlagIcon className="w-4 h-4" style={{ color: formData.color }} />
                                        </div>
                                        <div className="flex gap-2">
                                             <button
                                                  onClick={handleSave}
                                                  disabled={!formData.label.trim() || operationLoading}
                                                  className="flex items-center gap-1 px-2 py-1 bg-green-600 hover:bg-green-700 disabled:bg-green-800 disabled:opacity-50 text-white text-xs rounded"
                                             >
                                                  <PlusIcon className="w-3 h-3" />
                                                  {t('common.add')}
                                             </button>
                                             <button
                                                  onClick={handleCancel}
                                                  disabled={operationLoading}
                                                  className="flex items-center gap-1 px-2 py-1 bg-bg-active hover:bg-border-control disabled:opacity-50 text-fg text-xs rounded"
                                             >
                                                  <XIcon className="w-3 h-3" />
                                                  {t('priority.cancel')}
                                             </button>
                                        </div>
                                   </div>
                              ) : (
                                   <button
                                        type="button"
                                        onClick={handleStartAdd}
                                        disabled={operationLoading}
                                        className="w-full flex items-center gap-2 px-3 py-2 text-left text-accent-text hover:bg-bg-hover hover:text-accent-text transition-colors duration-150"
                                   >
                                        <PlusIcon className="w-4 h-4" />
                                        <span className="text-sm">{t('priority.addNewPriority')}</span>
                                   </button>
                              )}
                         </motion.div>
                    )}
               </AnimatePresence>
          </div>
     );
};

export default PrioritySelector;
