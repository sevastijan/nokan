/**
 * Hand-off of Nokan links from a browser to the native macOS client.
 *
 * Links in Slack, e-mail and other apps are ordinary https links, so macOS opens them in
 * the default browser. When the user turned the hand-off on in Settings (a cookie in that
 * browser), the proxy sends such a link to `/open-in-app`, which launches the app through
 * its `nokan://` URL scheme and still offers the web version.
 *
 * @module lib/mac-app-link
 */

/** Cookie that turns the hand-off on in one browser. Set from Settings, read by the proxy. */
export const MAC_APP_COOKIE = 'nokan_open_in_mac_app';

/** Page that launches the app and offers the web version. */
export const MAC_APP_HANDOFF_PATH = '/open-in-app';

/** Where the hand-off goes when the wanted target is not a safe in-app path. */
const FALLBACK_TARGET = '/dashboard';

/** Request facts the hand-off decision depends on. */
export interface HandoffRequest {
     /** HTTP method. */
     method: string;
     /** Path of the requested page. */
     pathname: string;
     /** Value of the {@link MAC_APP_COOKIE} cookie, if sent. */
     cookie: string | undefined;
     /** `Sec-Fetch-Mode` header. */
     fetchMode: string | null;
     /** `Sec-Fetch-Dest` header. */
     fetchDest: string | null;
     /** `Sec-Fetch-Site` header. */
     fetchSite: string | null;
}

/**
 * Tells whether a request is a link opened from outside Nokan that should go to the app.
 *
 * Only top-level page loads of board and task links that start outside the site qualify
 * (`Sec-Fetch-Site` is `none` for links opened by another app, `cross-site` for links
 * clicked on another site). Navigation inside Nokan, reloads of the web version reached
 * through "continue in the browser" and data requests are left alone.
 *
 * @param request - Facts about the request.
 * @returns `true` when the request should be redirected to the hand-off page.
 */
export function shouldHandOffToMacApp(request: HandoffRequest): boolean {
     if (request.cookie !== '1' || request.method !== 'GET') return false;
     if (!request.pathname.startsWith('/board/') && !request.pathname.startsWith('/t/')) return false;
     if (request.fetchMode !== 'navigate' || request.fetchDest !== 'document') return false;
     return request.fetchSite === 'none' || request.fetchSite === 'cross-site';
}

/**
 * Reduces a wanted target to a path inside Nokan, so the hand-off page can never be used
 * to send someone to another site.
 *
 * @param target - Path with optional query and hash, e.g. `/board/1?task=NG-12`.
 * @returns The target when it is a plain in-app path, otherwise `/dashboard`.
 */
export function safeAppTarget(target: string | null | undefined): string {
     if (!target || !target.startsWith('/') || target.startsWith('//')) return FALLBACK_TARGET;
     if (/[\\\u0000-\u001f]/.test(target)) return FALLBACK_TARGET;
     return target;
}

/**
 * Builds the `nokan://` link the macOS client opens.
 *
 * @param target - Path inside Nokan with optional query and hash.
 * @returns Deep link such as `nokan://open/board/1?task=NG-12`.
 */
export function macAppUrl(target: string): string {
     return `nokan://open${safeAppTarget(target)}`;
}
