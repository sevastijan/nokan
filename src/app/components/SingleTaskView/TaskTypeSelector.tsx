"use client";

import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { motion, AnimatePresence } from "framer-motion";
import { FaChevronDown, FaCheckSquare, FaLayerGroup, FaFire } from "react-icons/fa";
import { TaskType } from "@/app/types/globalTypes";
import { useDropdownManager } from "@/app/hooks/useDropdownManager";

interface TaskTypeSelectorProps {
  selectedType: TaskType;
  onChange: (type: TaskType) => void;
  disabled?: boolean;
  onDropdownToggle?: (isOpen: boolean) => void;
}

const COLOR_MAP: Record<string, { border: string; ring: string; bg: string; bgActive: string; text: string; textActive: string }> = {
  blue: { border: "border-accent/50", ring: "ring-accent/50", bg: "bg-accent/20", bgActive: "bg-accent/15", text: "text-accent-text", textActive: "text-accent-text" },
  purple: { border: "border-accent/50", ring: "ring-accent/50", bg: "bg-accent/20", bgActive: "bg-accent/15", text: "text-accent-text", textActive: "text-accent-text" },
  red: { border: "border-red-500/50", ring: "ring-red-500/50", bg: "bg-red-500/20", bgActive: "bg-red-500/15", text: "text-danger", textActive: "text-danger" },
};

const TaskTypeSelector: React.FC<TaskTypeSelectorProps> = ({
  selectedType,
  onChange,
  disabled = false,
}) => {
  const { t } = useTranslation();

  const TASK_TYPES: { value: TaskType; label: string; icon: React.ReactNode; description: string; color: string }[] = [
    {
      value: "task",
      label: t('taskVariant.newTask'),
      icon: <FaCheckSquare className="w-4 h-4" />,
      description: t('taskVariant.taskDesc'),
      color: "blue",
    },
    {
      value: "story",
      label: t('taskVariant.story'),
      icon: <FaLayerGroup className="w-4 h-4" />,
      description: t('taskVariant.storyFullDesc'),
      color: "purple",
    },
    {
      value: "bug",
      label: t('taskVariant.bug'),
      icon: <FaFire className="w-4 h-4" />,
      description: t('taskVariant.bugFullDesc'),
      color: "red",
    },
  ];

  const dropdownId = useMemo(
    () => `task-type-selector-${Math.random().toString(36).substr(2, 9)}`,
    []
  );
  const { isOpen, toggle, close } = useDropdownManager(dropdownId);

  const selectedOption = TASK_TYPES.find((item) => item.value === selectedType) || TASK_TYPES[0];

  const handleSelect = (type: TaskType) => {
    onChange(type);
    close();
  };

  const colors = COLOR_MAP[selectedOption.color] || COLOR_MAP.blue;

  return (
    <div className="relative w-full">
      <button
        type="button"
        onClick={toggle}
        disabled={disabled}
        className={`
          w-full flex items-center justify-between px-3 py-2.5 min-h-[46px]
          bg-bg-active/50 border rounded-lg text-fg
          transition-all duration-200
          ${disabled ? "opacity-50 cursor-not-allowed" : ""}
          ${isOpen ? `${colors.border} ring-2 ${colors.ring} bg-bg-active/70` : "border-border-control/50 hover:border-border-control"}
        `}
      >
        <div className="flex items-center gap-2.5 truncate">
          <div className={`p-1.5 rounded-md ${colors.bg}`}>
            <span className={colors.text}>
              {selectedOption.icon}
            </span>
          </div>
          <span className="truncate text-sm font-medium">{selectedOption.label}</span>
        </div>
        <FaChevronDown
          className={`w-3.5 h-3.5 text-fg-muted transition-transform duration-200 ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>

      <AnimatePresence>
        {isOpen && !disabled && (
          <motion.div
            initial={{ opacity: 0, y: -5, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -5, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className="absolute z-50 mt-2 w-full bg-bg-raised backdrop-blur-xl border border-border/50 rounded-xl shadow-2xl shadow-black/40 overflow-hidden"
          >
            {TASK_TYPES.map((type) => {
              const isSelected = selectedType === type.value;
              const tc = COLOR_MAP[type.color] || COLOR_MAP.blue;
              return (
                <button
                  key={type.value}
                  type="button"
                  onClick={() => handleSelect(type.value)}
                  className={`
                    w-full flex items-center gap-3 px-3 py-3 text-left
                    transition-all duration-150
                    border-b border-border/30 last:border-b-0
                    ${isSelected ? tc.bgActive : "hover:bg-bg-hover/50"}
                  `}
                >
                  <div className={`p-2 rounded-lg ${tc.bg}`}>
                    <span className={isSelected ? tc.text : "text-fg-muted"}>
                      {type.icon}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className={`text-sm font-medium ${isSelected ? tc.textActive : "text-fg"}`}>
                      {type.label}
                    </div>
                    <div className="text-xs text-fg-subtle mt-0.5">
                      {type.description}
                    </div>
                  </div>
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default TaskTypeSelector;
