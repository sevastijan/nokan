'use client';

import { useTranslation } from 'react-i18next';
import { AlertTriangle, Check, Loader2 } from 'lucide-react';
import type { AutosaveStatus } from '@/lib/autosave';

interface SaveStatusProps {
     status: AutosaveStatus;
}

/**
 * Save state of a documentation page: unsaved changes, saving, saved, or a
 * failed save that is being retried. Announced to screen readers.
 *
 * @param props - Current autosave status
 * @returns Inline status label, nothing before the first edit
 */
const SaveStatus = ({ status }: SaveStatusProps) => {
     const { t } = useTranslation();
     if (status === 'idle') return null;

     const view = {
          dirty: { icon: null, text: t('docs.unsaved', 'Niezapisane zmiany'), tone: 'text-fg-subtle' },
          saving: { icon: <Loader2 size={11} className="animate-spin" />, text: t('docs.saving', 'Zapisywanie…'), tone: 'text-fg-subtle' },
          saved: { icon: <Check size={11} />, text: t('docs.autoSaved', 'Zapisano'), tone: 'text-fg-subtle' },
          error: { icon: <AlertTriangle size={11} />, text: t('docs.saveError', 'Nie zapisano, ponawiam…'), tone: 'text-red-500' },
     }[status];

     return (
          <span role="status" aria-live="polite" className={`ml-auto flex items-center gap-1 text-xs ${view.tone}`}>
               {view.icon}
               {view.text}
          </span>
     );
};

export default SaveStatus;
