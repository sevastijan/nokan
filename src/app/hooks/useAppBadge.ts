'use client';

import { useEffect } from 'react';

/**
 * Shows a number on the icon of the installed app (iPhone, Mac dock). Browsers without it skip it.
 *
 * @param count - Number to show; 0 clears it, undefined leaves it as it is.
 */
export function useAppBadge(count: number | undefined): void {
     useEffect(() => {
          if (count === undefined || !('setAppBadge' in navigator)) return;
          (count > 0 ? navigator.setAppBadge(count) : navigator.clearAppBadge()).catch(() => undefined);
     }, [count]);
}
