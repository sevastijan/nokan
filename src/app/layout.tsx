import './styles/globals.css';
import { Instrument_Sans } from 'next/font/google';
import { Providers } from './providers';
import ClientLayout from './ClientLayout';
import { Toaster } from '@/components/ui/sonner';

export const dynamic = 'force-dynamic';

/** The one typeface of Nokan, exposed as --font-ui. The width axis lets tight labels narrow a little. */
const uiFont = Instrument_Sans({ subsets: ['latin', 'latin-ext'], axes: ['wdth'], variable: '--font-ui', display: 'swap' });

/** Viewport: `viewportFit: cover` makes the safe-area insets non-zero, so bottom bars can pad above the home indicator. */
export const viewport = {
     viewportFit: 'cover',
     themeColor: [
          { media: '(prefers-color-scheme: dark)', color: '#0E1D17' },
          { media: '(prefers-color-scheme: light)', color: '#DFE8E3' },
     ],
};

export const metadata = {
     title: 'Nokan',
     description: 'Leady, zadania i decyzje w jednym miejscu',
     appleWebApp: { capable: true, title: 'Nokan', statusBarStyle: 'default' as const },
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
          <html lang="pl" className={uiFont.variable} suppressHydrationWarning={true}>
               <body className="bg-bg-app text-fg font-sans overflow-x-hidden" suppressHydrationWarning={true}>
                    <Providers>
                         <ClientLayout>{children}</ClientLayout>
                    </Providers>

                    <Toaster position="top-right" duration={2500} />
               </body>
          </html>
     );
}
