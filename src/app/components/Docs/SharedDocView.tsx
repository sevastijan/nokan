'use client';

import { useCallback, useMemo } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import type { SharedPage, SharedTreeItem } from '@/server/services/wikiShare';

const BlockNoteEditor = dynamic(() => import('./BlockNoteWrapper'), {
     ssr: false,
     loading: () => <div className="p-8 text-fg-subtle">…</div>,
});

interface SharedDocViewProps {
     token: string;
     /** Page the link was created for. */
     root: SharedTreeItem;
     /** Page shown now (the root or one of its subpages). */
     page: SharedPage;
     /** Subpages included in the link (empty when they are not shared). */
     tree: SharedTreeItem[];
     /** Compact view inside an iframe. */
     embed: boolean;
}

/**
 * URL of a page within a share link.
 *
 * @param token - Share token
 * @param rootId - Shared page id
 * @param pageId - Target page id
 * @param embed - Keep the iframe view
 * @returns Public URL
 */
function shareHref(token: string, rootId: string, pageId: string, embed: boolean): string {
     const base = pageId === rootId ? `/share/docs/${token}` : `/share/docs/${token}/${pageId}`;
     return embed ? `${base}?embed=1` : base;
}

interface TreeProps {
     token: string;
     root: SharedTreeItem;
     items: SharedTreeItem[];
     currentId: string;
     embed: boolean;
}

/**
 * Navigation through the shared page and its subpages.
 *
 * @param props - Tree data and the current page
 * @returns Nested list of links
 */
function ShareTree({ token, root, items, currentId, embed }: TreeProps) {
     const children = useMemo(() => {
          const map = new Map<string, SharedTreeItem[]>();
          for (const item of items) {
               const key = item.parent_id ?? '';
               map.set(key, [...(map.get(key) ?? []), item]);
          }
          return map;
     }, [items]);

     const renderLevel = (parentId: string, depth: number): React.ReactNode => {
          const level = children.get(parentId);
          if (!level?.length) return null;
          return (
               <ul className={depth ? 'ml-3 border-l border-border-subtle pl-2' : ''}>
                    {level.map((item) => (
                         <li key={item.id}>
                              <Link href={shareHref(token, root.id, item.id, embed)} className={`block truncate rounded px-2 py-1 text-sm ${item.id === currentId ? 'bg-bg-hover text-fg font-medium' : 'text-fg-muted hover:text-fg'}`}>
                                   {item.icon || '📄'} {item.title}
                              </Link>
                              {renderLevel(item.id, depth + 1)}
                         </li>
                    ))}
               </ul>
          );
     };

     return (
          <nav aria-label="Strony" className="text-sm">
               <Link href={shareHref(token, root.id, root.id, embed)} className={`block truncate rounded px-2 py-1 ${root.id === currentId ? 'bg-bg-hover text-fg font-medium' : 'text-fg-muted hover:text-fg'}`}>
                    {root.icon || '📄'} {root.title}
               </Link>
               {renderLevel(root.id, 1)}
          </nav>
     );
}

/**
 * Read-only documentation page opened from a public share link, with the
 * shared subpages (if any) in a side list. Links between shared pages stay
 * inside the share view.
 *
 * @param props - Share data and view mode
 * @returns The page without app navigation, comments or editing
 */
const SharedDocView = ({ token, root, page, tree, embed }: SharedDocViewProps) => {
     const ids = useMemo(() => new Set([root.id, ...tree.map((t) => t.id)]), [root.id, tree]);

     const resolveLink = useCallback(
          (href: string) => {
               const id = href.split('?')[0].split('/').filter(Boolean).pop() ?? '';
               return ids.has(id) ? shareHref(token, root.id, id, embed) : href;
          },
          [ids, token, root.id, embed],
     );

     const updated = page.updated_at ? new Date(page.updated_at).toLocaleString('pl-PL', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Warsaw' }) : null;
     const hasTree = tree.length > 0;

     return (
          <div className="min-h-screen bg-bg-surface">
               <div className={`mx-auto px-3 sm:px-6 ${embed ? 'py-4' : 'py-6 sm:py-10'} ${hasTree ? 'max-w-6xl md:flex md:gap-8' : 'max-w-4xl'}`}>
                    {hasTree && (
                         <aside className="mb-6 md:mb-0 md:w-60 md:shrink-0">
                              <ShareTree token={token} root={root} items={tree} currentId={page.id} embed={embed} />
                         </aside>
                    )}
                    <main className="min-w-0 flex-1">
                         <header className={`${embed ? 'mb-3 pb-3' : 'mb-6 pb-5'} border-b border-border-subtle flex items-center gap-3`}>
                              <span className={embed ? 'text-2xl' : 'text-3xl'}>{page.icon || '📄'}</span>
                              <h1 className={`${embed ? 'text-lg' : 'text-xl sm:text-2xl'} font-bold text-fg`}>{page.title}</h1>
                         </header>
                         <BlockNoteEditor key={page.id} initialContent={page.content} readOnly resolveLink={resolveLink} />
                         <footer className={`${embed ? 'mt-6' : 'mt-12'} pt-4 border-t border-border-subtle text-xs text-fg-subtle`}>
                              {embed ? (
                                   <a href={shareHref(token, root.id, page.id, false)} target="_blank" rel="noopener noreferrer" className="hover:text-fg">
                                        Otwórz w Nokan
                                   </a>
                              ) : (
                                   <>Udostępnione z Nokan{updated ? ` · ostatnia zmiana ${updated}` : ''}</>
                              )}
                         </footer>
                    </main>
               </div>
          </div>
     );
};

export default SharedDocView;
