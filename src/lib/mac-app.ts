/**
 * Facts about the native macOS client (macos/ in this repo) that decide where the web app
 * offers its download. Pure functions, so they can be tested without a browser.
 *
 * @module lib/mac-app
 */

/** Id of the download card, the target of links that open it, e.g. `/profile#mac-app`. */
export const MAC_APP_SECTION_ID = 'mac-app';

/** Page every signed-in user can open that holds the download card. */
export const MAC_APP_DOWNLOAD_PAGE = `/profile#${MAC_APP_SECTION_ID}`;

/** The parts of `navigator` the platform check reads. */
export interface PlatformNavigator {
     /** User-Agent Client Hints, Chromium only. */
     userAgentData?: { platform?: string };
     /** Legacy platform string, e.g. `MacIntel`. */
     platform?: string;
     /** Full user agent string. */
     userAgent?: string;
     /** Touch points; an iPad reports a Mac user agent but has more than one. */
     maxTouchPoints?: number;
}

/**
 * Tells whether the browser runs on a Mac (not an iPad that claims to be one).
 *
 * @param nav - The browser's `navigator`, or `undefined` during SSR.
 * @returns `true` on macOS.
 */
export function isMacPlatform(nav: PlatformNavigator | undefined): boolean {
     if (!nav) return false;
     if ((nav.maxTouchPoints ?? 0) > 1) return false;
     const platform = nav.userAgentData?.platform || nav.platform || nav.userAgent || '';
     return /mac/i.test(platform);
}

/**
 * Tells whether the page runs inside the native macOS client, which injects the `nokan` message handler.
 *
 * @param win - The page's `window`, or `undefined` during SSR.
 * @returns `true` inside Nokan.app.
 */
export function isInsideMacApp(win: unknown): boolean {
     const webkit = (win as { webkit?: { messageHandlers?: Record<string, unknown> } } | undefined)?.webkit;
     return Boolean(webkit?.messageHandlers?.nokan);
}

/** What the sidebar knows when it decides on the download shortcut. */
export interface MacAppShortcutContext {
     /** The browser runs on a Mac. */
     isMac: boolean;
     /** The page already runs inside the app. */
     insideApp: boolean;
     /** The user sees Settings, which already hold the download card. */
     hasSettings: boolean;
}

/**
 * Tells whether the sidebar shows the download shortcut: on a Mac, outside the app,
 * for users without Settings (only owners have them).
 *
 * @param context - Platform, app and role facts.
 * @returns `true` when the shortcut is shown.
 */
export function showsMacAppShortcut({ isMac, insideApp, hasSettings }: MacAppShortcutContext): boolean {
     return isMac && !insideApp && !hasSettings;
}
