import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { useDispatch } from "react-redux";
import { useTranslation } from "react-i18next";
import { X, Search, UserPlus, UserMinus, Camera } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import TemplateSelector from "@/app/components/Board/TemplateSelector";
import CreateTemplateModal from "@/app/components/Board/CreateTemplateModal";
import { BoardTemplate, User } from "@/app/types/globalTypes";
import { useGetAllUsersQuery } from "@/app/store/apiSlice";
import { apiSlice } from "@/app/store/apiSlice";

const BoardModal = ({
  isOpen,
  mode,
  initialTitle = "",
  boardId,
  onClose,
  onSave,
  onDelete,
  selectedTemplate,
  onTemplateSelect,
  templateRefreshTrigger,
  currentUserId,
}: {
  isOpen: boolean;
  mode: "create" | "edit" | "delete";
  initialTitle?: string;
  boardId?: string;
  onClose: () => void;
  onSave: (
    title: string,
    templateId?: string | null,
    memberIds?: string[]
  ) => Promise<void>;
  onDelete?: () => Promise<void>;
  selectedTemplate?: BoardTemplate | null;
  onTemplateSelect?: (tpl: BoardTemplate | null) => void;
  templateRefreshTrigger?: number;
  currentUserId?: string;
}) => {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const [title, setTitle] = useState(initialTitle);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [showCreateTemplateModal, setShowCreateTemplateModal] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const templateSelectorRef = useRef<{ refreshTemplates: () => void }>(null);
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [memberSearch, setMemberSearch] = useState("");

  const { data: allUsers = [] } = useGetAllUsersQuery(undefined, {
    skip: mode !== "create",
  });

  useEffect(() => {
    setTitle(initialTitle);
  }, [initialTitle]);

  useEffect(() => {
    if (mode === "create" && templateSelectorRef.current) {
      templateSelectorRef.current.refreshTemplates();
    }
  }, [templateRefreshTrigger, mode]);

  // Pre-populate with creator when opening in create mode
  useEffect(() => {
    if (mode === "create" && currentUserId) {
      setSelectedMemberIds([currentUserId]);
      setMemberSearch("");
    }
  }, [mode, currentUserId, isOpen]);

  // Selected members, always including the creator
  const allSelectedMemberIds = useMemo(() => {
    const merged = new Set(selectedMemberIds);
    if (currentUserId) merged.add(currentUserId);
    return Array.from(merged);
  }, [selectedMemberIds, currentUserId]);

  const filteredUsers = useMemo(() => {
    if (!memberSearch.trim()) return allUsers;
    const term = memberSearch.toLowerCase();
    return allUsers.filter(
      (u: User) =>
        u.name?.toLowerCase().includes(term) ||
        u.email?.toLowerCase().includes(term)
    );
  }, [allUsers, memberSearch]);

  const toggleMember = (userId: string) => {
    if (userId === currentUserId) return;
    setSelectedMemberIds((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId]
    );
  };

  const handleSaveClick = async () => {
    const trimmed = title.trim();
    if (!trimmed) {
      alert("Board title is required");
      return;
    }
    try {
      if (mode === "create") {
        await onSave(
          trimmed,
          selectedTemplate?.id ?? null,
          allSelectedMemberIds
        );
      } else if (mode === "edit") {
        await onSave(trimmed);
      }
    } catch (err) {
      console.error("BoardModal onSave error:", err);
    }
  };

  const handleDeleteClick = async () => {
    if (onDelete) {
      try {
        await onDelete();
      } catch (err) {
        console.error("BoardModal onDelete error:", err);
      }
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !boardId) return;
    setAvatarUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('boardId', boardId);
      const res = await fetch('/api/upload-board-avatar', { method: 'POST', body: formData });
      if (res.ok) {
        dispatch(apiSlice.util.invalidateTags([{ type: 'Board', id: 'AVATARS' }]));
      }
    } catch (err) {
      console.error('Avatar upload failed:', err);
    } finally {
      setAvatarUploading(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  useEffect(() => {
    document.body.style.overflow = isOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  const getUserAvatar = (user: User) => {
    const img = user.custom_image || user.image;
    if (img) {
      return (
        <img
          src={img}
          alt={user.name || ""}
          className="w-8 h-8 rounded-full object-cover"
        />
      );
    }
    const initials = (user.name || user.email || "?")
      .split(" ")
      .map((w) => w[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();
    return (
      <div className="w-8 h-8 rounded-full bg-brand-600/30 flex items-center justify-center text-xs font-medium text-brand-300">
        {initials}
      </div>
    );
  };

  const totalSelected = allSelectedMemberIds.length;

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <motion.div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          >
            <motion.div
              className="bg-slate-900/95 border border-slate-700/50 text-white rounded-xl p-6 w-full max-w-md max-h-[90vh] overflow-y-auto shadow-2xl"
              initial={{ scale: 0.8, opacity: 0, y: 50 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.8, opacity: 0, y: 50 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-xl font-semibold">
                  {mode === "create"
                    ? t('boardModal.createNew')
                    : mode === "edit"
                    ? t('boardModal.edit')
                    : t('boardModal.delete')}
                </h2>
                <button
                  onClick={onClose}
                  className="text-slate-400 hover:text-white transition-colors"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Body */}
              <div className="space-y-4">
                {(mode === "create" || mode === "edit") && (
                  <div>
                    <label className="block text-sm font-medium mb-1.5 text-slate-300">
                      {t('boardModal.boardTitle')}
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="w-full bg-slate-900/50 text-white border border-slate-700/50 rounded-lg p-3 focus:outline-none focus:ring-2 focus:ring-brand-500/50 focus:border-brand-500/50 placeholder-slate-500 transition-colors"
                      placeholder={t('boardModal.enterTitle')}
                    />
                  </div>
                )}

                {mode === "create" && onTemplateSelect && (
                  <TemplateSelector
                    ref={templateSelectorRef}
                    selectedTemplate={selectedTemplate || undefined}
                    onTemplateSelect={onTemplateSelect}
                    onCreateTemplate={() => setShowCreateTemplateModal(true)}
                    disabled={false}
                    refreshTrigger={templateRefreshTrigger || 0}
                  />
                )}

                {/* Member picker - only in create mode */}
                {mode === "create" && currentUserId && (
                  <div>
                    <label className="block text-sm font-medium mb-1.5 text-slate-300">
                      {t('boardModal.members')}
                    </label>

                    {/* Search */}
                    <div className="relative mb-2">
                      <Search
                        size={16}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
                      />
                      <input
                        type="text"
                        value={memberSearch}
                        onChange={(e) => setMemberSearch(e.target.value)}
                        className="w-full bg-slate-900/50 text-white border border-slate-700/50 rounded-lg pl-9 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/50 focus:border-brand-500/50 placeholder-slate-500 transition-colors"
                        placeholder={t('boardModal.searchUsers')}
                      />
                    </div>

                    {/* Users */}
                      <div className="max-h-48 overflow-y-auto space-y-1 rounded-lg border border-slate-700/50 bg-slate-900/30 p-1">
                        {filteredUsers.length === 0 && (
                          <p className="text-slate-500 text-sm text-center py-3">
                            {t('boardModal.noUsersFound')}
                          </p>
                        )}
                        {filteredUsers
                          .slice()
                          .sort((a: User, b: User) => {
                            if (a.id === currentUserId) return -1;
                            if (b.id === currentUserId) return 1;
                            return 0;
                          })
                          .map((user: User) => {
                            const isCreator = user.id === currentUserId;
                            const isSelected =
                              allSelectedMemberIds.includes(user.id);
                            return (
                              <div
                                key={user.id}
                                onClick={() => toggleMember(user.id)}
                                className={`flex items-center gap-3 px-3 py-2 rounded-lg transition-colors ${
                                  isCreator
                                    ? "bg-brand-600/10 cursor-default"
                                    : isSelected
                                    ? "bg-brand-600/15 hover:bg-brand-600/20 cursor-pointer"
                                    : "hover:bg-slate-800/60 cursor-pointer"
                                }`}
                              >
                                {getUserAvatar(user)}
                                <div className="flex-1 min-w-0">
                                  <div className="text-sm font-medium text-white truncate">
                                    {user.custom_name || user.name || t('common.unknown')}
                                    {isCreator && (
                                      <span className="ml-2 text-xs text-brand-400 font-normal">
                                        {t('boardModal.creator')}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-xs text-slate-400 truncate">
                                    {user.email}
                                  </div>
                                </div>
                                {isCreator ? (
                                  <div className="w-7 h-7 rounded-full bg-brand-600/20 flex items-center justify-center">
                                    <UserPlus
                                      size={14}
                                      className="text-brand-400"
                                    />
                                  </div>
                                ) : isSelected ? (
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      toggleMember(user.id);
                                    }}
                                    className="w-7 h-7 rounded-full bg-red-600/20 flex items-center justify-center hover:bg-red-600/30 transition-colors"
                                  >
                                    <UserMinus
                                      size={14}
                                      className="text-red-400"
                                    />
                                  </button>
                                ) : (
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      toggleMember(user.id);
                                    }}
                                    className="w-7 h-7 rounded-full bg-slate-700/50 flex items-center justify-center hover:bg-brand-600/20 transition-colors"
                                  >
                                    <UserPlus
                                      size={14}
                                      className="text-slate-400"
                                    />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                      </div>

                    {/* Summary */}
                    {totalSelected > 0 && (
                      <p className="text-xs text-slate-500 mt-1.5">
                        {totalSelected} {t('boardModal.member', { count: totalSelected })} {t('boardModal.selected')}
                      </p>
                    )}
                  </div>
                )}

                {mode === "delete" && (
                  <p className="text-red-400">
                    {t('boardModal.confirmDelete')}
                  </p>
                )}
              </div>

              {/* Footer */}
              <div className="mt-6 flex justify-end gap-3">
                <button
                  onClick={onClose}
                  className="px-4 py-2 bg-slate-800 text-white rounded-lg hover:bg-slate-700 border border-slate-700/50 transition-colors"
                >
                  {t('boardModal.cancel')}
                </button>
                {mode === "delete" && onDelete ? (
                  <button
                    onClick={handleDeleteClick}
                    className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors"
                  >
                    {t('common.delete')}
                  </button>
                ) : (
                  <button
                    onClick={handleSaveClick}
                    disabled={!title.trim()}
                    className="px-4 py-2 bg-brand-600 text-white rounded-lg hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    {mode === "create" ? t('boardModal.create') : t('boardModal.save')}
                  </button>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Create Template Modal */}
      <CreateTemplateModal
        isOpen={showCreateTemplateModal}
        onClose={() => setShowCreateTemplateModal(false)}
        onTemplateCreated={(newTpl) => {
          templateSelectorRef.current?.refreshTemplates();
          onTemplateSelect?.(newTpl);
          setShowCreateTemplateModal(false);
        }}
      />
    </>
  );
};

export default BoardModal;
