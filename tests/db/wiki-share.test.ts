/**
 * Public read-only links to documentation pages.
 *
 * @module tests/db/wiki-share
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, createBoard, getDb } from './harness';
import { getSharedPage } from '@/server/services/wikiShare';

useTestDatabase();

test('pages are private until shared; a link can be replaced and revoked; only members change it', async () => {
     const seb = await createUser();
     const obcy = await createUser();
     const board = await createBoard(seb);
     const page = await call<any>('createWikiBoardPage', { title: 'Plan', board_id: board.id }, seb);
     assert.equal(page.share_token, null);
     assert.equal(await getSharedPage(getDb(), 'x'.repeat(43)), null);

     const on = await call<any>('setWikiPageSharing', { id: page.id, enabled: true }, seb);
     assert.match(on.share_token, /^[A-Za-z0-9_-]{43}$/);
     assert.equal((await getSharedPage(getDb(), on.share_token))?.title, 'Plan');
     // Turning on again keeps the same link.
     assert.equal((await call<any>('setWikiPageSharing', { id: page.id, enabled: true }, seb)).share_token, on.share_token);

     const renewed = await call<any>('setWikiPageSharing', { id: page.id, enabled: true, regenerate: true }, seb);
     assert.notEqual(renewed.share_token, on.share_token);
     assert.equal(await getSharedPage(getDb(), on.share_token), null);
     assert.equal((await getSharedPage(getDb(), renewed.share_token))?.title, 'Plan');

     await expectStatus(call('setWikiPageSharing', { id: page.id, enabled: false }, obcy), 404);
     assert.deepEqual(await call('setWikiPageSharing', { id: page.id, enabled: false }, seb), { share_token: null });
     assert.equal(await getSharedPage(getDb(), renewed.share_token), null);
     assert.equal(await getSharedPage(getDb(), "' OR 1=1 --"), null);
});
