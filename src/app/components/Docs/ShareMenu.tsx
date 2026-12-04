'use client';

import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Copy, Globe, Link2, RefreshCw } from 'lucide-react';
import { useSetWikiPageSharingMutation } from '@/app/store/apiSlice';
import { useOutsideClick } from '@/app/hooks/useOutsideClick';

interface ShareMenuProps {
     pageId: string;
     shareToken: string | null | undefined;
}

/**
 * @param token - Share token
 * @returns Absolute public URL of a shared page
 */
export function shareUrl(token: string): string {
     return `${window.location.origin}/share/docs/${token}`;
}

/**
 * "Udostępnij" button of a documentation page: turns the public read-only link
 * on or off, copies it, or replaces it (the old link stops working).
 *
 * @param props - Page and its current share token
 * @returns The button with its popover
 */
const ShareMenu = ({ pageId, shareToken }: ShareMenuProps) => {
     const { t } = useTranslation();
     const [open, setOpen] = useState(false);
     const [copied, setCopied] = useState(false);
     const [error, setError] = useState(false);
     const [setSharing, { isLoading }] = useSetWikiPageSharingMutation();
     const [token, setToken] = useState<string | null>(shareToken ?? null);
     const ref = useRef<HTMLDivElement>(null);
     useOutsideClick(ref, () => setOpen(false));

     const apply = async (enabled: boolean, regenerate = false) => {
          setError(false);
          try {
               const res = await setSharing({ id: pageId, enabled, regenerate }).unwrap();
               setToken(res.share_token);
               setCopied(false);
               if (res.share_token) await copy(res.share_token);
          } catch {
               setError(true);
          }
     };

     const copy = async (value: string) => {
          try {
               await navigator.clipboard.writeText(shareUrl(value));
               setCopied(true);
               setTimeout(() => setCopied(false), 2000);
          } catch {
               /* clipboard blocked: the URL stays selectable in the field */
          }
     };

     return (
          <div className="relative shrink-0" ref={ref}>
               <button
                    type="button"
                    onClick={() => setOpen((v) => !v)}
                    className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs transition-colors hover:bg-bg-hover ${token ? 'text-accent-text' : 'text-fg-muted'}`}
                    aria-expanded={open}
               >
                    {token ? <Globe size={13} /> : <Link2 size={13} />}
                    {t('docs.share.button', 'Udostępnij')}
               </button>
               {open && (
                    <div className="absolute right-0 top-full z-50 mt-1 w-[340px] rounded-xl border border-border bg-bg-raised p-4 shadow-2xl">
                         <label className="flex items-start gap-3 cursor-pointer">
                              <input type="checkbox" className="mt-0.5" checked={!!token} disabled={isLoading} onChange={(e) => void apply(e.target.checked)} />
                              <span>
                                   <span className="block text-sm font-medium text-fg">{t('docs.share.toggle', 'Link publiczny')}</span>
                                   <span className="block text-xs text-fg-subtle">{t('docs.share.hint', 'Każdy, kto ma link, może czytać tę stronę bez logowania. Bez komentarzy i edycji.')}</span>
                              </span>
                         </label>
                         {token && (
                              <div className="mt-3 space-y-2">
                                   <div className="flex items-center gap-2">
                                        <input readOnly value={shareUrl(token)} onFocus={(e) => e.target.select()} className="flex-1 min-w-0 rounded-md border border-border-subtle bg-bg-app px-2 py-1 text-xs text-fg" />
                                        <button type="button" onClick={() => void copy(token)} className="flex items-center gap-1 rounded-md bg-accent px-2 py-1 text-xs font-medium text-white">
                                             {copied ? <Check size={12} /> : <Copy size={12} />}
                                             {copied ? t('docs.share.copied', 'Skopiowano') : t('docs.share.copy', 'Kopiuj')}
                                        </button>
                                   </div>
                                   <button type="button" disabled={isLoading} onClick={() => void apply(true, true)} className="flex items-center gap-1 text-xs text-fg-subtle hover:text-fg">
                                        <RefreshCw size={11} />
                                        {t('docs.share.regenerate', 'Nowy link (stary przestanie działać)')}
                                   </button>
                              </div>
                         )}
                         {error && <p className="mt-2 text-xs text-red-500">{t('docs.share.error', 'Nie udało się zmienić udostępniania.')}</p>}
                    </div>
               )}
          </div>
     );
};

export default ShareMenu;
