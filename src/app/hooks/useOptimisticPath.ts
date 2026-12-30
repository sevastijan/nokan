'use client';

import { useCallback, useEffect, useState, type MouseEvent } from 'react';
import { usePathname } from 'next/navigation';

/** After this time a click that led nowhere (e.g. no network) stops marking its tab. */
const GIVE_UP_MS = 5000;

/** Result of {@link useOptimisticPath}. */
export interface OptimisticPath {
     /** Clicked address until the page arrives, then the real one. */
     path: string;
     /** Click handler of a menu link. */
     onNavigate: (event: MouseEvent, href: string) => void;
}

/**
 * Path for marking the current tab: it changes at the click, not when the new page is ready.
 *
 * @returns Path and the click handler.
 */
export function useOptimisticPath(): OptimisticPath {
     const pathname = usePathname();
     const [target, setTarget] = useState<{ href: string; from: string } | null>(null);

     useEffect(() => {
          if (!target) return;
          const timer = setTimeout(() => setTarget(null), GIVE_UP_MS);
          return () => clearTimeout(timer);
     }, [target]);

     const onNavigate = useCallback(
          (event: MouseEvent, href: string) => {
               const opensElsewhere = event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;
               if (!opensElsewhere) setTarget({ href, from: pathname });
          },
          [pathname],
     );

     // The click counts only until the address changes
     return { path: target && target.from === pathname ? target.href : pathname, onNavigate };
}
