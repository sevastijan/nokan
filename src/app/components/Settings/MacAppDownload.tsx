'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Laptop } from 'lucide-react';
import { buttonVariants, Kbd } from '@/components/ui';
import { cn } from '@/lib/utils';
import { MAC_APP_COOKIE } from '@/lib/mac-app-link';
import { MAC_APP_SECTION_ID } from '@/lib/mac-app';
import { useMacApp } from '@/app/hooks/useMacApp';

/** Latest build of the native macOS client (macos/ in this repo), published as a GitHub release asset. */
export const MAC_APP_DOWNLOAD_URL = 'https://github.com/sevastijan/nokan/releases/latest/download/Nokan-macOS.zip';

/** Command that lets Gatekeeper open the ad hoc signed app after download. */
const QUARANTINE_COMMAND = 'xattr -dr com.apple.quarantine /Applications/Nokan.app';

/** The hand-off cookie lives for a year; turning the setting off deletes it. */
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

/**
 * Reads whether links open in the macOS app in this browser.
 *
 * @returns `true` when the hand-off cookie is set.
 */
function readOpenLinksInApp(): boolean {
     return document.cookie.split('; ').includes(`${MAC_APP_COOKIE}=1`);
}

/**
 * Turns opening links in the macOS app on or off for this browser.
 * A cookie rather than local storage, because the proxy has to see it on the first request.
 *
 * @param enabled - Wanted state.
 */
function writeOpenLinksInApp(enabled: boolean): void {
     document.cookie = `${MAC_APP_COOKIE}=${enabled ? '1' : ''}; path=/; max-age=${enabled ? COOKIE_MAX_AGE_SECONDS : 0}; samesite=lax`;
}

/**
 * Card with the download of the native macOS client and the one-time install step, shown in
 * Settings and on the profile page. Inside the app itself it only confirms that the app is in use.
 */
export default function MacAppDownload() {
     const { t } = useTranslation();
     const { insideApp } = useMacApp();
     const [openLinksInApp, setOpenLinksInApp] = useState(false);
     const sectionRef = useRef<HTMLElement>(null);

     useEffect(() => {
          setOpenLinksInApp(readOpenLinksInApp());
          // The card renders after the page's own loading state, too late for the browser's hash scroll.
          if (window.location.hash === `#${MAC_APP_SECTION_ID}`) sectionRef.current?.scrollIntoView({ block: 'start' });
     }, []);

     const toggleOpenLinksInApp = () => {
          writeOpenLinksInApp(!openLinksInApp);
          setOpenLinksInApp(!openLinksInApp);
     };

     return (
          <section id={MAC_APP_SECTION_ID} ref={sectionRef} className="scroll-mt-4 rounded-lg border border-border bg-bg-raised p-4">
               <div className="flex items-start gap-3">
                    <Laptop className="mt-0.5 size-4 shrink-0 text-fg-subtle" strokeWidth={1.75} />
                    <div className="min-w-0 flex-1">
                         <h2 className="text-body font-semibold text-fg">{t('macApp.title')}</h2>
                         <p className="mt-0.5 text-small text-fg-muted">
                              {t('macApp.description')} <Kbd>⌥⌘N</Kbd>
                         </p>
                    </div>
               </div>

               {insideApp ? (
                    <p className="mt-3 text-small text-accent-text">{t('macApp.inApp')}</p>
               ) : (
                    <div className="mt-4 flex flex-col gap-3">
                         <a href={MAC_APP_DOWNLOAD_URL} className={buttonVariants({ variant: 'primary', className: 'self-start' })}>
                              <Download strokeWidth={1.75} />
                              {t('macApp.download')}
                         </a>
                         <p className="text-small text-fg-muted">{t('macApp.installHint')}</p>
                         <code className="block overflow-x-auto rounded-md border border-border-subtle bg-bg-surface px-3 py-2 font-mono text-small text-fg">
                              {QUARANTINE_COMMAND}
                         </code>
                         <p className="text-small text-fg-subtle">{t('macApp.requirements')}</p>
                         <div className="flex items-start gap-3 border-t border-border-subtle pt-3">
                              <div className="min-w-0 flex-1">
                                   <p id="mac-app-open-links" className="text-body font-medium text-fg">
                                        {t('macApp.openLinks')}
                                   </p>
                                   <p className="mt-0.5 text-small text-fg-muted">{t('macApp.openLinksHint')}</p>
                              </div>
                              <button
                                   type="button"
                                   role="switch"
                                   aria-checked={openLinksInApp}
                                   aria-labelledby="mac-app-open-links"
                                   onClick={toggleOpenLinksInApp}
                                   className={cn(
                                        'relative mt-0.5 h-5 w-9 shrink-0 cursor-pointer rounded-full border transition-colors',
                                        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                                        openLinksInApp ? 'border-accent bg-accent' : 'border-border bg-bg-surface',
                                   )}
                              >
                                   <span
                                        className={cn(
                                             'absolute top-0.5 left-0.5 size-3.5 rounded-full transition-transform',
                                             openLinksInApp ? 'translate-x-4 bg-accent-fg' : 'bg-fg-muted',
                                        )}
                                   />
                              </button>
                         </div>
                    </div>
               )}
          </section>
     );
}
