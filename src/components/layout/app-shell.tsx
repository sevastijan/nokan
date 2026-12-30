'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import Sidebar from './sidebar';
import { PageHeader } from './page-header';
import { PageHeaderProvider, usePageHeaderOverride } from './page-header-context';
import { getRouteHeader } from './route-headers';

/**
 * Renders the shell header from the route defaults merged with the page override.
 */
function ShellHeader() {
     const pathname = usePathname();
     const { t } = useTranslation();
     const override = usePageHeaderOverride();
     const defaults = getRouteHeader(pathname, t);
     const hidden = override?.hidden ?? defaults.hidden;

     if (hidden) return null;

     return (
          <PageHeader
               title={override?.title ?? defaults.title}
               crumbs={override?.crumbs ?? defaults.crumbs}
               titleAddon={override?.titleAddon}
               actions={override?.actions}
               primaryAction={override?.primaryAction}
               compactOnMobile={override?.compactOnMobile}
          />
     );
}

/**
 * Props of {@link AppShell}.
 */
export interface AppShellProps {
     /** Page content. */
     children: ReactNode;
     /** Logged-in users get the sidebar and the page header; guests get the bare page. */
     authenticated: boolean;
}

/**
 * One skeleton for every signed-in route: sidebar (240px) + 52px {@link PageHeader} + content.
 */
export function AppShell({ children, authenticated }: AppShellProps) {
     if (!authenticated) return <main className="min-h-screen">{children}</main>;

     return (
          <PageHeaderProvider>
               <Sidebar />
               <main className="flex min-h-screen flex-col pt-11 md:ml-sidebar md:pt-0">
                    <ShellHeader />
                    <div className="flex min-h-0 flex-1 flex-col">{children}</div>
               </main>
          </PageHeaderProvider>
     );
}
