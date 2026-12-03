'use client';

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Laptop } from 'lucide-react';
import { buttonVariants, Kbd } from '@/components/ui';

/** Latest build of the native macOS client (macos/ in this repo), published as a GitHub release asset. */
export const MAC_APP_DOWNLOAD_URL = 'https://github.com/sevastijan/nokan/releases/latest/download/Nokan-macOS.zip';

/** Command that lets Gatekeeper open the ad hoc signed app after download. */
const QUARANTINE_COMMAND = 'xattr -dr com.apple.quarantine /Applications/Nokan.app';

/**
 * Tells whether the page runs inside the native macOS client, which injects the `nokan` message handler.
 *
 * @returns `true` inside Nokan.app, `false` in a regular browser or during SSR.
 */
function isInsideMacApp(): boolean {
     if (typeof window === 'undefined') return false;
     const webkit = (window as unknown as { webkit?: { messageHandlers?: Record<string, unknown> } }).webkit;
     return Boolean(webkit?.messageHandlers?.nokan);
}

/**
 * Settings card with the download of the native macOS client and the one-time install step.
 * Inside the app itself it only confirms that the app is in use.
 */
export default function MacAppDownload() {
     const { t } = useTranslation();
     const [insideApp, setInsideApp] = useState(false);

     useEffect(() => {
          setInsideApp(isInsideMacApp());
     }, []);

     return (
          <section className="rounded-lg border border-border bg-bg-raised p-4">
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
                    </div>
               )}
          </section>
     );
}
