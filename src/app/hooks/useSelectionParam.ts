'use client';

import { useCallback, useEffect } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

/** Width below which a detail covers the list. */
const PHONE = '(max-width: 767px)';

/**
 * Our part of the history entry. The router's own object must not be handed back to it:
 * Next then treats the call as its own and does not refresh `useSearchParams`.
 *
 * @returns State to keep on the current entry.
 */
const ownState = () => (window.history.state?.nokanDetail ? { nokanDetail: true } : {});

/**
 * Keeps the selected record in the address, so it can be linked and reloaded.
 * On phones opening a record adds a history step: the system "back" returns to the list.
 *
 * @param name - Query parameter.
 * @returns Selected id, and functions to select and to go back to the list.
 */
export function useSelectionParam(name: string) {
     const params = useSearchParams();
     const pathname = usePathname();
     const selected = params.get(name);

     const urlWith = useCallback(
          (id: string | null) => {
               const next = new URLSearchParams(window.location.search);
               if (id) next.set(name, id);
               else next.delete(name);
               const query = next.toString();
               return query ? `${pathname}?${query}` : pathname;
          },
          [name, pathname],
     );

     const select = useCallback(
          (id: string | null) => {
               const opensOverList = !!id && !new URLSearchParams(window.location.search).has(name) && window.matchMedia(PHONE).matches;
               if (opensOverList) window.history.pushState({ nokanDetail: true }, '', urlWith(id));
               else window.history.replaceState(ownState(), '', urlWith(id));
          },
          [name, urlWith],
     );

     const close = useCallback(() => {
          if (window.history.state?.nokanDetail) window.history.back();
          else window.history.replaceState(ownState(), '', urlWith(null));
     }, [urlWith]);

     return { selected, select, close };
}

/**
 * Hides the phone tab bar while a detail covers the screen.
 *
 * @param open - Whether a detail is open.
 */
export function usePhoneDetail(open: boolean): void {
     useEffect(() => {
          if (!open) return;
          document.documentElement.dataset.phoneDetail = '';
          return () => {
               delete document.documentElement.dataset.phoneDetail;
          };
     }, [open]);
}
