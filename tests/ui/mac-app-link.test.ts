import { test } from 'node:test';
import assert from 'node:assert/strict';
import { macAppUrl, safeAppTarget, shouldHandOffToMacApp, type HandoffRequest } from '../../src/lib/mac-app-link';

const fromSlack: HandoffRequest = { method: 'GET', pathname: '/board/b1', cookie: '1', fetchMode: 'navigate', fetchDest: 'document', fetchSite: 'none' };

test('hands off board links opened from another app or site', () => {
     assert.equal(shouldHandOffToMacApp(fromSlack), true);
     assert.equal(shouldHandOffToMacApp({ ...fromSlack, fetchSite: 'cross-site' }), true);
     assert.equal(shouldHandOffToMacApp({ ...fromSlack, pathname: '/board/b1/docs/p1' }), true);
});

test('leaves everything else in the browser', () => {
     assert.equal(shouldHandOffToMacApp({ ...fromSlack, cookie: undefined }), false);
     assert.equal(shouldHandOffToMacApp({ ...fromSlack, cookie: '0' }), false);
     // Navigation inside Nokan, including "continue in the browser"
     assert.equal(shouldHandOffToMacApp({ ...fromSlack, fetchSite: 'same-origin' }), false);
     // Data requests and browsers that send no fetch metadata
     assert.equal(shouldHandOffToMacApp({ ...fromSlack, fetchMode: 'cors', fetchDest: 'empty' }), false);
     assert.equal(shouldHandOffToMacApp({ ...fromSlack, fetchMode: null, fetchDest: null, fetchSite: null }), false);
     assert.equal(shouldHandOffToMacApp({ ...fromSlack, method: 'POST' }), false);
     assert.equal(shouldHandOffToMacApp({ ...fromSlack, pathname: '/dashboard' }), false);
     assert.equal(shouldHandOffToMacApp({ ...fromSlack, pathname: '/boardroom' }), false);
});

test('builds the deep link and refuses targets outside the app', () => {
     assert.equal(macAppUrl('/board/b1?task=NG-12'), 'nokan://open/board/b1?task=NG-12');
     assert.equal(safeAppTarget('/board/b1?task=NG-12#comments'), '/board/b1?task=NG-12#comments');
     for (const bad of [null, undefined, '', 'https://evil.example', '//evil.example', '/\\evil.example', 'board/b1', '/board\n']) {
          assert.equal(safeAppTarget(bad), '/dashboard');
     }
     assert.equal(macAppUrl('//evil.example'), 'nokan://open/dashboard');
});
