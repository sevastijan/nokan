const CACHE_VERSION = 'nokan-v2';
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const PAGES_CACHE = `${CACHE_VERSION}-pages`;

const OFFLINE_URL = '/offline';

// Precache the offline fallback page during install
self.addEventListener('install', (event) => {
     event.waitUntil(
          caches
               .open(PAGES_CACHE)
               .then((cache) => cache.add(OFFLINE_URL))
               .then(() => self.skipWaiting())
     );
});

// Clean up old caches on activation
self.addEventListener('activate', (event) => {
     event.waitUntil(
          caches
               .keys()
               .then((keys) =>
                    Promise.all(
                         keys
                              .filter((key) => !key.startsWith(CACHE_VERSION))
                              .map((key) => caches.delete(key))
                    )
               )
               .then(() => self.clients.claim())
     );
});

self.addEventListener('fetch', (event) => {
     const { request } = event;
     const url = new URL(request.url);

     // Network-only: API routes and Supabase
     if (
          url.pathname.startsWith('/api/') ||
          url.hostname.includes('supabase')
     ) {
          return;
     }

     // Board and task links opened from outside Nokan (Slack, e-mail) go to the server untouched.
     // A fetch from here would reach it as a same-origin request, and the proxy could no longer
     // tell that the link came from another app and should open in the macOS client.
     if (request.mode === 'navigate' && url.pathname.startsWith('/board/') && !request.referrer.startsWith(self.location.origin)) {
          return;
     }

     // Cache-first: Next.js static assets (content-hashed, immutable)
     if (url.pathname.startsWith('/_next/static/')) {
          event.respondWith(
               caches.match(request).then(
                    (cached) =>
                         cached ||
                         fetch(request).then((response) => {
                              const clone = response.clone();
                              caches.open(STATIC_CACHE).then((cache) => cache.put(request, clone));
                              return response;
                         })
               )
          );
          return;
     }

     // Cache-first: images and fonts
     if (
          request.destination === 'image' ||
          request.destination === 'font'
     ) {
          event.respondWith(
               caches.match(request).then(
                    (cached) =>
                         cached ||
                         fetch(request).then((response) => {
                              const clone = response.clone();
                              caches.open(STATIC_CACHE).then((cache) => cache.put(request, clone));
                              return response;
                         })
               )
          );
          return;
     }

     // Network-first: HTML navigations
     if (request.mode === 'navigate') {
          event.respondWith(
               fetch(request)
                    .then((response) => {
                         const clone = response.clone();
                         caches.open(PAGES_CACHE).then((cache) => cache.put(request, clone));
                         return response;
                    })
                    .catch(() =>
                         caches.match(request).then(
                              (cached) => cached || caches.match(OFFLINE_URL)
                         )
                    )
          );
          return;
     }
});

/**
 * Shows the number of leads waiting on the app icon; browsers without the Badging API ignore it.
 *
 * @param {number | undefined} count - Leads to call; undefined leaves the badge as it is.
 * @returns {Promise<void>}
 */
function updateBadge(count) {
     if (typeof count !== 'number' || !('setAppBadge' in self.navigator)) return Promise.resolve();
     return (count > 0 ? self.navigator.setAppBadge(count) : self.navigator.clearAppBadge()).catch(() => undefined);
}

// ─── Push Notifications ──────────────────────────────────────────
self.addEventListener('push', (event) => {
     if (!event.data) return;

     let data;
     try {
          data = event.data.json();
     } catch {
          data = { title: 'Nokan', body: event.data.text() };
     }

     const options = {
          body: data.body || '',
          icon: '/android-chrome-192x192.png',
          badge: '/favicon-32x32.png',
          tag: data.tag || 'nokan-notification',
          renotify: true,
          data: {
               url: data.url || '/',
          },
     };

     event.waitUntil(Promise.all([self.registration.showNotification(data.title || 'Nokan', options), updateBadge(data.badge)]));
});

self.addEventListener('notificationclick', (event) => {
     event.notification.close();

     const targetUrl = event.notification.data?.url || '/';

     event.waitUntil(
          self.clients
               .matchAll({ type: 'window', includeUncontrolled: true })
               .then((clients) => {
                    // Focus existing window if open
                    for (const client of clients) {
                         if (new URL(client.url).origin === self.location.origin) {
                              client.navigate(targetUrl);
                              return client.focus();
                         }
                    }
                    // Otherwise open new window
                    return self.clients.openWindow(targetUrl);
               })
     );
});
