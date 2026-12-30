import type { SVGProps } from 'react';
import type { NavId } from '@/lib/navigation';

/** Icons drawn for the menu: one 24px grid, one 1.8px line. */
const PATHS: Record<NavId | 'search', string> = {
     dashboard: 'M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4M12 8a4 4 0 100 8 4 4 0 000-8z',
     leads: 'M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2',
     boards: 'M4 4h4v16H4zM10 4h4v10h-4zM16 4h4v13h-4z',
     calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
     chat: 'M4 5h16v11H9l-5 4z',
     mailing: 'M3 6h18v12H3zM3 7l9 6 9-6',
     invoices: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
     docs: 'M6 3h8l4 4v14H6zM14 3v4h4',
     search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l4 4',
};

/**
 * Menu icon.
 *
 * @param props.name - Tab id or `search`.
 * @returns A decorative SVG in the text colour.
 */
export function NavIcon({ name, ...props }: { name: NavId | 'search' } & SVGProps<SVGSVGElement>) {
     return (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
               <path d={PATHS[name]} />
          </svg>
     );
}
