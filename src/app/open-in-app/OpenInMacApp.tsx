'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { Laptop } from 'lucide-react';
import { buttonVariants } from '@/components/ui';
import { macAppUrl } from '@/lib/mac-app-link';

interface OpenInMacAppProps {
     /** Safe path inside Nokan the link pointed to, with query and hash. */
     target: string;
}

/**
 * Launches the macOS app through its `nokan://` scheme as soon as the page loads.
 * The page stays behind in the browser tab with a way to retry or to stay on the web.
 */
export default function OpenInMacApp({ target }: OpenInMacAppProps) {
     const { t } = useTranslation();
     const appUrl = macAppUrl(target);

     useEffect(() => {
          window.location.href = appUrl;
     }, [appUrl]);

     return (
          <div className="flex min-h-screen items-center justify-center p-6">
               <section className="w-full max-w-sm rounded-lg border border-border bg-bg-raised p-6 text-center">
                    <Laptop className="mx-auto size-6 text-fg-subtle" strokeWidth={1.75} />
                    <h1 className="mt-3 text-body font-semibold text-fg">{t('macApp.handoff.title')}</h1>
                    <p className="mt-1 text-small text-fg-muted">{t('macApp.handoff.description')}</p>
                    <div className="mt-5 flex flex-col gap-2">
                         <a href={appUrl} className={buttonVariants({ variant: 'primary' })}>
                              {t('macApp.handoff.retry')}
                         </a>
                         <Link href={target} className={buttonVariants({ variant: 'secondary' })}>
                              {t('macApp.handoff.continueInBrowser')}
                         </Link>
                    </div>
                    <p className="mt-4 text-small text-fg-subtle">{t('macApp.handoff.hint')}</p>
               </section>
          </div>
     );
}
