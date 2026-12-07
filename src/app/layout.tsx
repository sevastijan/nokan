import './styles/globals.css';
import { Geist, Geist_Mono } from 'next/font/google';
import { Providers } from './providers';
import ClientLayout from './ClientLayout';
import { Toaster } from '@/components/ui/sonner';

export const dynamic = 'force-dynamic';

/** Interface typeface of the Nokan design system, exposed as --font-geist-sans. */
const geistSans = Geist({ subsets: ['latin', 'latin-ext'], variable: '--font-geist-sans', display: 'swap' });

/** Monospace typeface for task keys, shortcuts and IDs, exposed as --font-geist-mono. */
const geistMono = Geist_Mono({ subsets: ['latin', 'latin-ext'], variable: '--font-geist-mono', display: 'swap' });

/** Viewport: `viewportFit: cover` makes the safe-area insets non-zero, so bottom bars can pad above the home indicator. */
export const viewport = {
     viewportFit: 'cover',
     themeColor: [
          { media: '(prefers-color-scheme: dark)', color: '#0A0C0F' },
          { media: '(prefers-color-scheme: light)', color: '#F6F7F9' },
     ],
};

export const metadata = {
     title: 'Nokan Taskboard',
     description: 'Taskboard application',
     icons: {
          icon: [
               { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
               { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
          ],
          shortcut: '/favicon.ico',
          apple: '/apple-touch-icon.png',
     },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
     return (
          <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`} suppressHydrationWarning={true}>
               <body className="bg-bg-app text-fg font-sans overflow-x-hidden" suppressHydrationWarning={true}>
                    <Providers>
                         <ClientLayout>{children}</ClientLayout>
                    </Providers>

                    <Toaster position="top-right" duration={2500} />
               </body>
          </html>
     );
}
