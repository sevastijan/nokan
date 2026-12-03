'use client';

import DocsLayout from '@/app/components/Docs/DocsLayout';
import { useTranslation } from 'react-i18next';
import { BookOpen } from 'lucide-react';
import { EmptyState } from '@/components/ui';

/**
 * Docs index: the tree lives in the layout, so the content area only asks to pick a page.
 * It never claims there are no pages, because the tree may contain many.
 */
export default function DocsPage() {
     const { t } = useTranslation();

     return (
          <DocsLayout>
               <div className="flex h-[70vh] items-center justify-center">
                    <EmptyState icon={<BookOpen />} title={t('docs.pickPageTitle')} description={t('docs.pickPageText')} />
               </div>
          </DocsLayout>
     );
}
