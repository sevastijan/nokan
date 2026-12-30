'use client';

import { useRef, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { useEnterMotion } from '@/app/hooks/useEnterMotion';
import { getSectionKey } from '@/lib/navigation';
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
 * Page area. Screens with the shell header scroll with the window and need room for the phone's tab
 * bar at the end; full-window screens keep that room inside their own lists. Going to another
 * section plays a short entrance.
 *
 * @param props.children - Page.
 */
function ShellContent({ children }: { children: ReactNode }) {
     const { t } = useTranslation();
     const pathname = usePathname();
     const override = usePageHeaderOverride();
     const fillsWindow = override?.hidden ?? getRouteHeader(pathname, t).hidden;
     const ref = useRef<HTMLDivElement>(null);
     useEnterMotion(ref, getSectionKey(pathname));
     return <div ref={ref} className={fillsWindow ? 'flex min-h-0 flex-1 flex-col' : 'flex min-h-0 flex-1 flex-col pb-[var(--tabbar-space)]'}>{children}</div>;
}

/**
 * Props of {@link AppShell}.
 */
export interface AppShellProps {
     /** Page content. */
     children: ReactNode;
     /** Logged-in users get the menu and the page header; guests get the bare page. */
     authenticated: boolean;
}

/**
 * One skeleton for every signed-in route: menu, {@link PageHeader} and content. Screens built on
 * `ListSheet` bring their own header and fill the window.
 */
export function AppShell({ children, authenticated }: AppShellProps) {
     if (!authenticated) return <main className="min-h-screen">{children}</main>;

     return (
          <PageHeaderProvider>
               <Sidebar />
               <main className="flex min-h-dvh flex-col md:ml-sidebar">
                    <ShellHeader />
                    <ShellContent>{children}</ShellContent>
               </main>
          </PageHeaderProvider>
     );
}
