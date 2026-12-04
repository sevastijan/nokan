'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

/**
 * Counts the pages visited inside the app since it was loaded, so a view can tell whether
 * "back" leads to another Nokan page or out of the app (a task opened from Slack or a bookmark).
 *
 * @module lib/nav-history
 */

let pagesVisited = 0;

/**
 * Records every in-app page change. Mount once, in the client layout.
 */
export function useTrackNavigation(): void {
     const pathname = usePathname();
     useEffect(() => {
          pagesVisited += 1;
     }, [pathname]);
}

/**
 * Tells whether the browser's back step stays inside the app.
 *
 * @returns `true` when at least one other Nokan page was visited before the current one.
 */
export function canGoBackInApp(): boolean {
     return pagesVisited > 1;
}
