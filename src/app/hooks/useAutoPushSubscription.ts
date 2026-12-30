'use client';

import { useEffect, useRef } from 'react';
import { canPush, subscribeToPush } from '@/lib/push-client';

/** localStorage key: 'true' when the user turned push off on this device. */
export const PUSH_OPTED_OUT_KEY = 'nokan_push_opted_out';

/**
 * Restores the push subscription of a device that already allowed notifications, for example after
 * the browser dropped it. It never asks for the permission: that happens only after a tap in the
 * profile, because a question at start gets refused and iPhone ignores it.
 *
 * @param userId - Signed-in user, or null.
 */
export function useAutoPushSubscription(userId: string | null): void {
     const attempted = useRef(false);

     useEffect(() => {
          if (!userId || attempted.current || !canPush()) return;
          if (Notification.permission !== 'granted' || localStorage.getItem(PUSH_OPTED_OUT_KEY) === 'true') return;
          attempted.current = true;
          void (async () => {
               try {
                    const registration = await navigator.serviceWorker.ready;
                    if (!(await registration.pushManager.getSubscription())) await subscribeToPush();
               } catch {
                    // Best effort: the profile shows the real state and lets the user retry
               }
          })();
     }, [userId]);
}
