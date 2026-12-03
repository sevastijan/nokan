'use client';

import Link from 'next/link';
import { useTranslation } from 'react-i18next';

export default function NotFoundContent() {
     const { t } = useTranslation();

     return (
          <div className="min-h-screen flex flex-col items-center justify-center bg-bg-app p-6">
               <div className="text-center">
                    <h1 className="text-6xl font-bold text-fg mb-4">{t('notFound.title')}</h1>
                    <h2 className="text-2xl text-fg-muted mb-8">{t('notFound.subtitle')}</h2>
                    <Link
                         href="/"
                         className="bg-bg-active hover:bg-bg-hover text-fg px-6 py-3 rounded-lg font-medium transition-all"
                    >
                         {t('notFound.goHome')}
                    </Link>
               </div>
          </div>
     );
}
