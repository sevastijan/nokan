'use client';

import { useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Search, ClipboardList, Users, X } from 'lucide-react';
import { Button, IconButton, Input, Kbd, Select } from '@/components/ui';

type SortOption = 'name' | 'tasks' | 'members' | 'newest' | 'custom';

interface DashboardToolbarProps {
     searchTerm: string;
     onSearchChange: (value: string) => void;
     hasTasksOnly: boolean;
     setHasTasksOnly: (value: boolean) => void;
     hasMembersOnly: boolean;
     setHasMembersOnly: (value: boolean) => void;
     sortBy: SortOption;
     setSortBy: (value: SortOption) => void;
     onClearFilters: () => void;
}

/**
 * Search, filters and sorting of the projects list. "/" focuses the search, Escape clears it.
 * Creating a project is the page header's primary action.
 *
 * @param props - {@link DashboardToolbarProps}.
 * @returns The toolbar row.
 */
export const DashboardToolbar = ({ searchTerm, onSearchChange, hasTasksOnly, setHasTasksOnly, hasMembersOnly, setHasMembersOnly, sortBy, setSortBy, onClearFilters }: DashboardToolbarProps) => {
     const { t } = useTranslation();
     const inputRef = useRef<HTMLInputElement>(null);
     const hasActiveFilters = searchTerm || hasTasksOnly || hasMembersOnly || (sortBy !== 'newest' && sortBy !== 'custom');

     useEffect(() => {
          const handler = (e: KeyboardEvent) => {
               if (e.key === '/' && !e.ctrlKey && !e.metaKey) {
                    const tag = (e.target as HTMLElement)?.tagName;
                    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
                    e.preventDefault();
                    inputRef.current?.focus();
               }
               if (e.key === 'Escape' && document.activeElement === inputRef.current) {
                    inputRef.current?.blur();
                    if (searchTerm) onSearchChange('');
               }
          };
          window.addEventListener('keydown', handler);
          return () => window.removeEventListener('keydown', handler);
     }, [searchTerm, onSearchChange]);

     const SORT_OPTIONS: { value: SortOption; label: string }[] = [
          { value: 'custom', label: 'Własna kolejność' },
          { value: 'newest', label: t('dashboard.newest') },
          { value: 'name', label: t('dashboard.nameAZ') },
          { value: 'tasks', label: t('dashboard.mostTasks') },
          { value: 'members', label: t('dashboard.mostMembers') },
     ];

     return (
          <div className="flex flex-wrap items-center gap-2">
               <Input
                    ref={inputRef}
                    wrapperClassName="w-full sm:w-72"
                    leadingIcon={<Search />}
                    placeholder={t('dashboard.searchProjects')}
                    aria-label={t('dashboard.searchProjects')}
                    value={searchTerm}
                    onChange={(e) => onSearchChange(e.target.value)}
                    trailing={
                         searchTerm ? (
                              <IconButton aria-label={t('common.clearFilters')} size="sm" className="size-6" icon={<X />} onClick={() => onSearchChange('')} />
                         ) : (
                              <Kbd className="hidden sm:inline-flex">/</Kbd>
                         )
                    }
               />
               <Button size="sm" variant={hasTasksOnly ? 'secondary' : 'ghost'} aria-pressed={hasTasksOnly} leadingIcon={<ClipboardList />} onClick={() => setHasTasksOnly(!hasTasksOnly)}>
                    {t('dashboard.withTasks')}
               </Button>
               <Button size="sm" variant={hasMembersOnly ? 'secondary' : 'ghost'} aria-pressed={hasMembersOnly} leadingIcon={<Users />} onClick={() => setHasMembersOnly(!hasMembersOnly)}>
                    {t('dashboard.withTeam')}
               </Button>
               <Select size="sm" aria-label={t('dashboard.sort')} value={sortBy} onChange={(e) => setSortBy(e.target.value as SortOption)} wrapperClassName="w-44">
                    {SORT_OPTIONS.map((option) => (
                         <option key={option.value} value={option.value}>
                              {option.label}
                         </option>
                    ))}
               </Select>
               {hasActiveFilters && (
                    <Button size="sm" variant="ghost" leadingIcon={<X />} onClick={onClearFilters}>
                         {t('dashboard.clearAll')}
                    </Button>
               )}
          </div>
     );
};
