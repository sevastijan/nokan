/**
 * Web push subscription of this browser.
 *
 * @module lib/push-client
 */

/**
 * @param value - VAPID key in base64url.
 * @returns The key as bytes.
 */
function keyBytes(value: string): ArrayBuffer {
     const base64 = (value + '='.repeat((4 - (value.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
     return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)).buffer as ArrayBuffer;
}

/** @returns Whether this browser can receive push. On iPhone only the installed app can. */
export function canPush(): boolean {
     return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

/** Subscribes this browser and saves it on the server. The permission must already be granted. */
export async function subscribeToPush(): Promise<void> {
     const registration = await navigator.serviceWorker.ready;
     const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!) });
     const response = await fetch('/api/push/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subscription: subscription.toJSON() }) });
     if (response.ok) return;
     await subscription.unsubscribe();
     throw new Error('Push subscription was not saved');
}
