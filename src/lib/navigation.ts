/**
 * Main navigation of Nokan: which tabs exist, in what order and for whom.
 *
 * @module lib/navigation
 */

/** Tab ids; also translation keys under `nav.` and icon names. */
export type NavId = 'dashboard' | 'leads' | 'boards' | 'calendar' | 'chat' | 'mailing' | 'invoices' | 'docs';

/** What the signed-in person may open. */
export interface NavAccess {
     isOwner: boolean;
     mailing: boolean;
     invoicing: boolean;
}

/** One tab. */
export interface NavEntry {
     id: NavId;
     href: string;
     /** Path prefixes that belong to the tab. */
     prefixes: string[];
}

/** Every tab with its access rule, in menu order: from what needs attention daily to reference material. */
const ENTRIES: ReadonlyArray<NavEntry & { allowed: (access: NavAccess) => boolean }> = [
     { id: 'dashboard', href: '/dashboard', prefixes: ['/dashboard'], allowed: () => true },
     { id: 'leads', href: '/crm', prefixes: ['/crm'], allowed: (a) => a.isOwner },
     { id: 'boards', href: '/boards', prefixes: ['/boards', '/board', '/t'], allowed: () => true },
     { id: 'calendar', href: '/calendar', prefixes: ['/calendar'], allowed: () => true },
     { id: 'chat', href: '/chat', prefixes: ['/chat'], allowed: () => true },
     { id: 'mailing', href: '/outreach', prefixes: ['/outreach'], allowed: (a) => a.mailing },
     { id: 'invoices', href: '/invoices', prefixes: ['/invoices'], allowed: (a) => a.invoicing },
     { id: 'docs', href: '/docs', prefixes: ['/docs'], allowed: (a) => a.isOwner },
];

/**
 * @param access - What the person may open.
 * @returns Tabs to show, in menu order.
 */
export function getNavEntries(access: NavAccess): NavEntry[] {
     return ENTRIES.filter((entry) => entry.allowed(access)).map(({ id, href, prefixes }) => ({ id, href, prefixes }));
}

/**
 * @param pathname - Current path.
 * @param prefix - Path prefix.
 * @returns Whether the path is the prefix or lies under it.
 */
export function isUnder(pathname: string, prefix: string): boolean {
     return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/**
 * @param entry - Tab.
 * @param pathname - Current path.
 * @returns Whether the path belongs to the tab.
 */
export function isNavActive(entry: Pick<NavEntry, 'prefixes'>, pathname: string): boolean {
     return entry.prefixes.some((prefix) => isUnder(pathname, prefix));
}

/**
 * Part of the address that makes a separate screen for the eye: a section, and for boards the board.
 * Moving inside one (filters, records beside a list) keeps the key.
 *
 * @param pathname - Current path.
 * @returns Key of the screen.
 */
export function getSectionKey(pathname: string): string {
     const [section = '', id = '', ...rest] = pathname.split('/').filter(Boolean);
     // A card has two addresses (`/t/KEY` and `/board/<id>/task/<id>`); the switch between them is not a move
     if (section === 't' || (section === 'board' && rest[0] === 'task')) return 'task';
     if (section === 'board') return [section, id, ...rest.slice(0, 1)].join('/');
     return section;
}
