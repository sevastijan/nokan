'use client';

import { useLayoutEffect, useRef, type RefObject } from 'react';

/** Where the new content comes from. */
export type EnterFrom = 'below' | 'right';

/** Length of the transition; long enough to be seen, too short to wait for. */
const DURATION_MS = 200;

/**
 * Plays a short entrance whenever the content of an element changes to another page or record.
 * The element itself is never remounted, so its state and focus stay; a new change simply
 * restarts the motion, and clicks are not blocked in the meantime.
 *
 * @param ref - Element holding the content.
 * @param contentKey - Identity of the content; a change plays the motion.
 * @param from - Direction of the entrance on wide screens. Phones only fade: their full-screen
 * sheets are `position: fixed`, which a transform on an ancestor would displace.
 */
export function useEnterMotion(ref: RefObject<HTMLElement | null>, contentKey: string | null | undefined, from: EnterFrom = 'below'): void {
     const previous = useRef(contentKey);
     useLayoutEffect(() => {
          if (previous.current === contentKey) return;
          previous.current = contentKey;
          const el = ref.current;
          if (!el?.animate || !contentKey || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
          const shift = from === 'right' ? 'translateX(12px)' : 'translateY(8px)';
          const wide = window.matchMedia('(min-width: 768px)').matches;
          const animation = el.animate(wide ? [{ opacity: 0, transform: shift }, { opacity: 1, transform: 'none' }] : [{ opacity: 0 }, { opacity: 1 }], {
               duration: DURATION_MS,
               easing: 'cubic-bezier(0.2, 0, 0, 1)',
          });
          return () => animation.cancel();
     }, [ref, contentKey, from]);
}
