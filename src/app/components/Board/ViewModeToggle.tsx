'use client';

import { FiGrid, FiList } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';

interface ViewModeToggleProps {
     viewMode: 'columns' | 'list';
     onViewModeChange: (mode: 'columns' | 'list') => void;
}

const ViewModeToggle = ({ viewMode, onViewModeChange }: ViewModeToggleProps) => {
     const { t } = useTranslation();
     return (
          <div className="flex bg-bg-raised/50 rounded-lg p-0.5 border border-border/50">
               <button
                    onClick={() => onViewModeChange('columns')}
                    className={`
                         flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-md transition-colors
                         ${viewMode === 'columns' ? 'bg-bg-active text-fg' : 'text-fg-muted hover:text-fg'}
                    `}
               >
                    <FiGrid className="w-4 h-4" />
                    <span className="hidden sm:inline font-medium">{t('board.boardView')}</span>
               </button>
               <button
                    onClick={() => onViewModeChange('list')}
                    className={`
                         flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-md transition-colors
                         ${viewMode === 'list' ? 'bg-bg-active text-fg' : 'text-fg-muted hover:text-fg'}
                    `}
               >
                    <FiList className="w-4 h-4" />
                    <span className="hidden sm:inline font-medium">{t('board.listView')}</span>
               </button>
          </div>
     );
};

export default ViewModeToggle;
