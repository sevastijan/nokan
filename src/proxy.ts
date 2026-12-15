import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server';
import { withAuth, type NextRequestWithAuth } from 'next-auth/middleware';
import { MAC_APP_COOKIE, MAC_APP_HANDOFF_PATH, shouldHandOffToMacApp } from '@/lib/mac-app-link';

const requireSession = withAuth({
     pages: {
          signIn: '/api/auth/signin',
     },
});

/**
 * Sends board and task links opened from outside Nokan to the macOS app when the user
 * asked for that in Settings; every other request goes through the session check.
 * The hand-off comes first, so it also works in a browser that is not signed in.
 */
export default function proxy(request: NextRequest, event: NextFetchEvent) {
     const { pathname, search } = request.nextUrl;
     const handOff = shouldHandOffToMacApp({
          method: request.method,
          pathname,
          cookie: request.cookies.get(MAC_APP_COOKIE)?.value,
          fetchMode: request.headers.get('sec-fetch-mode'),
          fetchDest: request.headers.get('sec-fetch-dest'),
          fetchSite: request.headers.get('sec-fetch-site'),
     });
     if (handOff) {
          const url = request.nextUrl.clone();
          url.pathname = MAC_APP_HANDOFF_PATH;
          url.search = `?to=${encodeURIComponent(`${pathname}${search}`)}`;
          return NextResponse.redirect(url);
     }
     return requireSession(request as NextRequestWithAuth, event);
}

export const config = {
     matcher: [
          '/dashboard/:path*',
          '/board/:path*',
          '/t/:path*',
          '/calendar/:path*',
          '/chat/:path*',
          '/profile/:path*',
          '/outreach/:path*',
          '/invoices/:path*',
     ],
};
