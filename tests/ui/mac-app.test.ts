/**
 * Tests of the macOS client facts that decide where the download is offered.
 * Run: npm run test:ui
 *
 * @module tests/ui/mac-app
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isInsideMacApp, isMacPlatform, showsMacAppShortcut, MAC_APP_DOWNLOAD_PAGE } from '../../src/lib/mac-app';

test('a Mac is recognised from client hints, platform or user agent', () => {
     assert.equal(isMacPlatform({ userAgentData: { platform: 'macOS' } }), true);
     assert.equal(isMacPlatform({ platform: 'MacIntel', maxTouchPoints: 0 }), true);
     assert.equal(isMacPlatform({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15' }), true);
});

test('Windows, Linux, iPhone, iPad and SSR are not a Mac', () => {
     assert.equal(isMacPlatform({ userAgentData: { platform: 'Windows' } }), false);
     assert.equal(isMacPlatform({ platform: 'Linux x86_64' }), false);
     assert.equal(isMacPlatform({ platform: 'iPhone', maxTouchPoints: 5 }), false);
     assert.equal(isMacPlatform({ platform: 'MacIntel', maxTouchPoints: 5 }), false);
     assert.equal(isMacPlatform(undefined), false);
});

test('the app is detected by its injected message handler', () => {
     assert.equal(isInsideMacApp({ webkit: { messageHandlers: { nokan: {} } } }), true);
     assert.equal(isInsideMacApp({ webkit: { messageHandlers: {} } }), false);
     assert.equal(isInsideMacApp({}), false);
     assert.equal(isInsideMacApp(undefined), false);
});

test('the sidebar shortcut shows only on a Mac, outside the app, without Settings', () => {
     assert.equal(showsMacAppShortcut({ isMac: true, insideApp: false, hasSettings: false }), true);
     assert.equal(showsMacAppShortcut({ isMac: true, insideApp: false, hasSettings: true }), false);
     assert.equal(showsMacAppShortcut({ isMac: true, insideApp: true, hasSettings: false }), false);
     assert.equal(showsMacAppShortcut({ isMac: false, insideApp: false, hasSettings: false }), false);
});

test('the shortcut leads to the card on the profile page', () => {
     assert.equal(MAC_APP_DOWNLOAD_PAGE, '/profile#mac-app');
});
