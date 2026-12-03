'use client';

import { useTranslation } from 'react-i18next';

interface FilterPopoverProps {
     hasTasksOnly: boolean;
     setHasTasksOnly: (v: boolean) => void;
     hasMembersOnly: boolean;
     setHasMembersOnly: (v: boolean) => void;
     clearFilters: () => void;
}

export const FilterPopover = ({ hasTasksOnly, setHasTasksOnly, hasMembersOnly, setHasMembersOnly, clearFilters }: FilterPopoverProps) => {
     const { t } = useTranslation();

     return (
          <div className="w-48 bg-bg-raised/95 border border-border/50 rounded-lg shadow-xl z-50 p-3 text-sm text-fg">
               <div className="font-medium text-fg mb-2">{t('dashboard.filters')}</div>
               <label className="flex items-center mb-2 space-x-2 hover:bg-bg-hover/30 px-2 py-1 rounded cursor-pointer">
                    <input type="checkbox" checked={hasTasksOnly} onChange={(e) => setHasTasksOnly(e.target.checked)} className="form-checkbox text-accent-text focus:ring-accent" />
                    <span>{t('dashboard.hasTasks')}</span>
               </label>
               <label className="flex items-center mb-2 space-x-2 hover:bg-bg-hover/30 px-2 py-1 rounded cursor-pointer">
                    <input type="checkbox" checked={hasMembersOnly} onChange={(e) => setHasMembersOnly(e.target.checked)} className="form-checkbox text-accent-text focus:ring-accent" />
                    <span>{t('dashboard.hasTeamMembers')}</span>
               </label>
               <button onClick={clearFilters} className="mt-2 text-xs text-accent-text hover:text-accent-text">
                    {t('dashboard.clearAll')}
               </button>
          </div>
     );
};
