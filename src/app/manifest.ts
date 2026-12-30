import type { MetadataRoute } from 'next';

/**
 * Web app manifest: installed from the browser, Nokan opens on "Dziś" without the browser bars.
 *
 * @returns The manifest.
 */
export default function manifest(): MetadataRoute.Manifest {
     return {
          id: '/',
          name: 'Nokan',
          short_name: 'Nokan',
          description: 'Leady, zadania i decyzje w jednym miejscu',
          start_url: '/dashboard',
          display: 'standalone',
          background_color: '#0E1D17',
          theme_color: '#0E1D17',
          icons: [
               {
                    src: '/android-chrome-192x192.png',
                    sizes: '192x192',
                    type: 'image/png',
               },
               {
                    src: '/android-chrome-512x512.png',
                    sizes: '512x512',
                    type: 'image/png',
               },
               {
                    src: '/apple-touch-icon.png',
                    sizes: '180x180',
                    type: 'image/png',
               },
               {
                    src: '/favicon-16x16.png',
                    sizes: '16x16',
                    type: 'image/png',
               },
               {
                    src: '/favicon-32x32.png',
                    sizes: '32x32',
                    type: 'image/png',
               },
          ],
     };
}
