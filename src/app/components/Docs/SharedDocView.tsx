'use client';

import dynamic from 'next/dynamic';
import type { SharedPage } from '@/server/services/wikiShare';

const BlockNoteEditor = dynamic(() => import('./BlockNoteWrapper'), {
     ssr: false,
     loading: () => <div className="p-8 text-fg-subtle">…</div>,
});

interface SharedDocViewProps {
     page: SharedPage;
}

/**
 * Read-only documentation page opened from a public share link.
 *
 * @param props - Page title, icon and BlockNote content
 * @returns The page without app navigation, comments or editing
 */
const SharedDocView = ({ page }: SharedDocViewProps) => (
     <div className="min-h-screen bg-bg-app">
          <div className="max-w-4xl mx-auto px-3 sm:px-6 py-6 sm:py-10">
               <header className="mb-6 pb-5 border-b border-border-subtle flex items-center gap-3">
                    <span className="text-3xl">{page.icon || '📄'}</span>
                    <h1 className="text-xl sm:text-2xl font-bold text-fg">{page.title}</h1>
               </header>
               <BlockNoteEditor initialContent={page.content} readOnly />
               <footer className="mt-12 pt-4 border-t border-border-subtle text-xs text-fg-subtle">
                    Udostępnione z Nokan{page.updated_at ? ` · ostatnia zmiana ${new Date(page.updated_at).toLocaleString('pl-PL', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Warsaw' })}` : ''}
               </footer>
          </div>
     </div>
);

export default SharedDocView;
