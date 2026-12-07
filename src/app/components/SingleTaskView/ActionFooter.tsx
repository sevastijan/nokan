'use client';

import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';
import { Button, Kbd } from '@/components/ui';

export interface ActionFooterProps {
     /** Whether the title is filled in; creating is disabled without it. */
     canCreate: boolean;
     /** Whether the task is being created. */
     isSaving: boolean;
     /** Creates the task. */
     onCreate: () => void;
     /** Closes the view without creating. */
     onCancel: () => void;
}

/**
 * Footer of the new-task form. Existing tasks have no footer: they save automatically.
 *
 * @param props - {@link ActionFooterProps}.
 * @returns The footer with "Anuluj" and the primary "Utwórz zadanie".
 */
const ActionFooter = ({ canCreate, isSaving, onCreate, onCancel }: ActionFooterProps) => {
     const { t } = useTranslation();
     // Bottom padding grows by the home-indicator inset so the buttons are never under it on iOS.
     return (
          <footer className="flex shrink-0 items-center gap-2 border-t border-border-subtle px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-5">
               <span className="hidden items-center gap-1 text-caption text-fg-subtle sm:inline-flex">
                    <Kbd>Ctrl</Kbd>
                    <Kbd>Enter</Kbd>
                    <span className="ml-1">{t('task.createTask')}</span>
               </span>
               <span className="flex-1" />
               <Button variant="ghost" onClick={onCancel} disabled={isSaving}>
                    {t('common.cancel')}
               </Button>
               <Button variant="primary" leadingIcon={<Plus />} onClick={onCreate} disabled={!canCreate || isSaving}>
                    {isSaving ? t('task.saving') : t('task.createTask')}
               </Button>
          </footer>
     );
};

export default ActionFooter;
