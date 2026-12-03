import { RefObject, useEffect } from 'react';

export function useOutsideClick(refs: RefObject<HTMLElement | null> | RefObject<HTMLElement | null>[], handler: (event: MouseEvent | TouchEvent) => void, enabled: boolean = true) {
     useEffect(() => {
          if (!enabled) return;

          const listener = (event: MouseEvent | TouchEvent) => {
               const target = event.target as HTMLElement | null;

               if (!target) return;

               // Ignore clicks on elements marked to be excluded (dropdowns, mentions, etc.)
               if (target.closest?.('[data-ignore-outside-click]')) return;

               // Ignore clicks inside Headless UI portals (menus and dialogs opened from within the refs)
               if (target.closest?.('[data-headlessui-portal], #headlessui-portal-root')) return;

               const refArray = Array.isArray(refs) ? refs : [refs];

               const isOutside = refArray.every((ref) => {
                    const el = ref.current;
                    return !el || !el.contains(target);
               });

               if (isOutside) {
                    handler(event);
               }
          };

          document.addEventListener('mousedown', listener);
          document.addEventListener('touchstart', listener);

          return () => {
               document.removeEventListener('mousedown', listener);
               document.removeEventListener('touchstart', listener);
          };
     }, [refs, handler, enabled]);
}
