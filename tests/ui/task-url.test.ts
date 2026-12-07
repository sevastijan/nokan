/**
 * Task page addresses: short `/t/<key>` links and the board-scoped fallback.
 *
 * @module tests/ui/task-url
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shortTaskPath, taskPath, taskUrl } from '../../src/lib/task-url';
import { shouldHandOffToMacApp } from '../../src/lib/mac-app-link';

const BOARD = '356e88a1-4e14-4ec8-9580-ae71d94ce8ba';
const TASK = '429247ac-2943-47bc-a0ba-0bac2bb131fa';

test('a task key gives the short address, normalized to upper case', () => {
     assert.equal(shortTaskPath('CA-50'), '/t/CA-50');
     assert.equal(shortTaskPath(' ng-12 '), '/t/NG-12');
     assert.equal(taskPath(BOARD, 'fc-107'), '/t/FC-107');
});

test('anything that is not a key keeps the board-scoped address', () => {
     assert.equal(shortTaskPath(TASK), null);
     assert.equal(shortTaskPath('NG-0'), null);
     assert.equal(shortTaskPath(null), null);
     assert.equal(taskPath(BOARD, TASK), `/board/${BOARD}/task/${TASK}`);
     assert.equal(taskPath('b 1', 'a/b'), '/board/b%201/task/a%2Fb');
});

test('absolute links join the app origin without a double slash', () => {
     assert.equal(taskUrl('https://nokan.nkdlab.space/', BOARD, 'CA-50'), 'https://nokan.nkdlab.space/t/CA-50');
     assert.equal(taskUrl('https://nokan.nkdlab.space', BOARD, TASK), `https://nokan.nkdlab.space/board/${BOARD}/task/${TASK}`);
});

test('short links opened from another app go to the Mac app like board links', () => {
     const base = { method: 'GET', cookie: '1', fetchMode: 'navigate', fetchDest: 'document', fetchSite: 'none' } as const;
     assert.equal(shouldHandOffToMacApp({ ...base, pathname: '/t/CA-50' }), true);
     assert.equal(shouldHandOffToMacApp({ ...base, pathname: '/terms' }), false);
});
