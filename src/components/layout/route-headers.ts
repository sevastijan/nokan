import type { TFunction } from 'i18next';
import type { Crumb } from './page-header';

/** Default header of a route, used when the page does not override it. */
export interface RouteHeader {
     /** Page title. */
     title: string;
     /** Parent breadcrumbs. */
     crumbs?: Crumb[];
     /** The page still renders its own bar (migrated in a later step). */
     hidden?: boolean;
}

/** Routes that draw their own header. */
const FULL_WINDOW = ['/dashboard', '/crm', '/chat', '/search', '/calendar'];

/**
 * Maps a pathname to its default header so every route gets the same bar.
 *
 * @param pathname - Current Next.js pathname.
 * @param t - i18next translate function.
 * @returns Default header for the route.
 */
export function getRouteHeader(pathname: string, t: TFunction): RouteHeader {
     const settings: Crumb = { label: t('nav.settings'), href: '/settings' };
     const crm: Crumb = { label: t('nav.leads'), href: '/crm' };

     // Board pages and short task links (`/t/NG-12`) render their own bar
     if (pathname.startsWith('/board/') || pathname.startsWith('/t/')) return { title: '', hidden: true };
     if (pathname.startsWith('/docs')) return { title: '', hidden: true };
     // Screens with their own list and header fill the window
     if (FULL_WINDOW.includes(pathname)) return { title: '', hidden: true };
     if (pathname.startsWith('/boards')) return { title: t('nav.boards') };
     if (pathname.startsWith('/profile')) return { title: t('nav.profile') };
     if (pathname.startsWith('/settings')) return { title: t('nav.settings') };
     if (/^\/outreach\/[^/]+\/sequences\//.test(pathname)) return { title: 'Kampania', crumbs: [{ label: 'Mailing', href: '/outreach' }] };
     if (pathname.startsWith('/outreach/')) return { title: 'Przestrzeń', crumbs: [{ label: 'Mailing', href: '/outreach' }] };
     if (pathname.startsWith('/outreach')) return { title: 'Mailing', crumbs: [] };
     if (pathname === '/invoices/settings') return { title: 'Ustawienia faktur', crumbs: [{ label: 'Faktury', href: '/invoices' }] };
     if (pathname.startsWith('/invoices')) return { title: '', hidden: true };
     if (pathname.startsWith('/crm/companies/')) return { title: t('crm.company'), crumbs: [crm, { label: t('crm.companies'), href: '/crm/companies' }] };
     if (pathname.startsWith('/crm/companies')) return { title: t('crm.companies'), crumbs: [crm] };
     if (pathname.startsWith('/crm/deals/')) return { title: t('crm.deal'), crumbs: [crm, { label: 'Etapy', href: '/crm?view=stages' }] };
     if (pathname.startsWith('/crm')) return { title: 'Podsumowanie', crumbs: [crm] };
     if (pathname.startsWith('/design-system')) return { title: 'Design system', crumbs: [settings] };
     return { title: 'Nokan' };
}
