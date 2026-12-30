'use client';

import { SessionProvider } from 'next-auth/react';
import { Provider } from 'react-redux';
import store from './store/index';
import { ReactNode } from 'react';
import { ThemeProvider } from 'next-themes';
import './i18n/config';

/**
 * Root client providers: theme (data-theme on <html>, following the system until the user picks one), auth session and Redux store.
 *
 * @param props.children - Application tree.
 */
export function Providers({ children }: { children: ReactNode }) {
     return (
          <ThemeProvider attribute="data-theme" defaultTheme="system" themes={['dark', 'light']} enableSystem disableTransitionOnChange>
               <SessionProvider refetchOnWindowFocus={false}>
                    <Provider store={store}>{children}</Provider>
               </SessionProvider>
          </ThemeProvider>
     );
}
