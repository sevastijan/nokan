'use client';

import { JSX, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';
import { AddTaskFormProps } from './types';

/**
 * "Dodaj zadanie" row right under the last card of a column (`nk-column__add`).
 *
 * @param props - {@link AddTaskFormProps}; only `columnId` and `onOpenAddTask` are used.
 * @returns The add row button.
 */
const AddTaskForm = ({ columnId, onOpenAddTask }: AddTaskFormProps): JSX.Element => {
     const { t } = useTranslation();
     const handleClick = useCallback(() => {
          onOpenAddTask(columnId);
     }, [columnId, onOpenAddTask]);

     return (
          <button
               type="button"
               onClick={handleClick}
               className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-small text-fg-subtle transition-colors hover:bg-bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-accent"
          >
               <Plus className="size-4" strokeWidth={1.75} />
               <span>{t('column.addTask')}</span>
          </button>
     );
};

export default AddTaskForm;
