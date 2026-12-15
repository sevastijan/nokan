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

/**
 * Maps a pathname to its default header so every route gets the same 52px bar.
 *
 * @param pathname - Current Next.js pathname.
 * @param t - i18next translate function.
 * @returns Default header for the route.
 */
export function getRouteHeader(pathname: string, t: TFunction): RouteHeader {
     const settings: Crumb = { label: t('nav.settings'), href: '/settings' };
     const crm: Crumb = { label: 'CRM', href: '/crm/dashboard' };

     // Board pages and short task links (`/t/NG-12`) render their own bar
     if (pathname.startsWith('/board/') || pathname.startsWith('/t/')) return { title: '', hidden: true };
     if (pathname.startsWith('/dashboard')) return { title: t('nav.dashboard') };
     if (pathname.startsWith('/calendar')) return { title: t('nav.calendar') };
     if (pathname.startsWith('/chat')) return { title: t('nav.channels') };
     if (pathname.startsWith('/docs')) return { title: t('nav.docs') };
     if (pathname.startsWith('/profile')) return { title: t('nav.profile') };
     if (pathname.startsWith('/settings')) return { title: t('nav.settings') };
     if (/^\/outreach\/[^/]+\/sequences\//.test(pathname)) return { title: 'Sekwencja', crumbs: [{ label: 'Outreach', href: '/outreach' }] };
     if (pathname.startsWith('/outreach/')) return { title: 'Przestrzeń', crumbs: [{ label: 'Outreach', href: '/outreach' }] };
     if (pathname.startsWith('/outreach')) return { title: 'Outreach', crumbs: [] };
     if (pathname.startsWith('/invoices')) return { title: 'Faktury', crumbs: [] };
     if (pathname.startsWith('/crm/pipeline')) return { title: 'Pipeline', crumbs: [crm] };
     if (pathname.startsWith('/crm/companies/')) return { title: t('crm.company'), crumbs: [crm, { label: t('crm.companies'), href: '/crm/companies' }] };
     if (pathname.startsWith('/crm/companies')) return { title: t('crm.companies'), crumbs: [crm] };
     if (pathname.startsWith('/crm/deals/')) return { title: t('crm.deal'), crumbs: [crm, { label: 'Pipeline', href: '/crm/pipeline' }] };
     if (pathname.startsWith('/crm')) return { title: t('crm.dashboard'), crumbs: [{ label: 'CRM' }] };
     if (pathname.startsWith('/design-system')) return { title: 'Design system', crumbs: [settings] };
     return { title: 'Nokan' };
}
