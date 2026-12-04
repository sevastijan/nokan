/**
 * Public read-only links to documentation pages and their options.
 *
 * @module tests/db/wiki-share
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, createBoard, getDb } from './harness';
import { resolveShare, sendShareLink, verifySharePassword, recordShareView, type ShareMailer } from '@/server/services/wikiShare';

useTestDatabase();

/**
 * @param token - Share token
 * @returns Title of the page the link opens, or the resolution status
 */
async function openTitle(token: string): Promise<string> {
     const res = await resolveShare(getDb(), token);
     return res.status === 'ok' ? res.page.title : res.status;
}

test('pages are private until shared; a link can be replaced and revoked; only members change it', async () => {
     const seb = await createUser();
     const obcy = await createUser();
     const board = await createBoard(seb);
     const page = await call<any>('createWikiBoardPage', { title: 'Plan', board_id: board.id }, seb);
     assert.equal(page.share_token, null);
     assert.equal(await openTitle('x'.repeat(43)), 'not_found');

     const on = await call<any>('setWikiPageSharing', { id: page.id, enabled: true }, seb);
     assert.match(on.share_token, /^[A-Za-z0-9_-]{43}$/);
     assert.equal(await openTitle(on.share_token), 'Plan');
     // Turning on again keeps the same link.
     assert.equal((await call<any>('setWikiPageSharing', { id: page.id, enabled: true }, seb)).share_token, on.share_token);

     const renewed = await call<any>('setWikiPageSharing', { id: page.id, enabled: true, regenerate: true }, seb);
     assert.notEqual(renewed.share_token, on.share_token);
     assert.equal(await openTitle(on.share_token), 'not_found');
     assert.equal(await openTitle(renewed.share_token), 'Plan');

     await expectStatus(call('setWikiPageSharing', { id: page.id, enabled: false }, obcy), 404);
     await expectStatus(call('getWikiShareSettings', page.id, obcy), 404);
     assert.equal((await call<any>('setWikiPageSharing', { id: page.id, enabled: false }, seb)).share_token, null);
     assert.equal(await openTitle(renewed.share_token), 'not_found');
     assert.equal(await openTitle("' OR 1=1 --"), 'not_found');
});

test('expiry: past dates are refused, an expired link says so, removing the date restores it', async () => {
     const seb = await createUser();
     const board = await createBoard(seb);
     const page = await call<any>('createWikiBoardPage', { title: 'Oferta', board_id: board.id }, seb);
     const { share_token } = await call<any>('setWikiPageSharing', { id: page.id, enabled: true }, seb);

     await expectStatus(call('setWikiPageSharing', { id: page.id, expires_at: new Date(Date.now() - 1000).toISOString() }, seb), 400);
     await expectStatus(call('setWikiPageSharing', { id: page.id, expires_at: 'jutro' }, seb), 400);
     const set = await call<any>('setWikiPageSharing', { id: page.id, expires_at: new Date(Date.now() + 86400_000).toISOString() }, seb);
     assert.ok(set.expires_at);
     assert.equal(await openTitle(share_token), 'Oferta');

     await getDb().wiki_pages.update({ where: { id: page.id }, data: { share_expires_at: new Date(Date.now() - 1000) } });
     assert.equal(await openTitle(share_token), 'expired');
     await call('setWikiPageSharing', { id: page.id, expires_at: null }, seb);
     assert.equal(await openTitle(share_token), 'Oferta');
});

test('password: the page asks for it, a correct one yields a cookie, changing it invalidates the cookie; the hash never leaves the server', async () => {
     const seb = await createUser();
     const board = await createBoard(seb);
     const page = await call<any>('createWikiBoardPage', { title: 'Tajne', board_id: board.id }, seb);
     const { share_token } = await call<any>('setWikiPageSharing', { id: page.id, enabled: true }, seb);

     await expectStatus(call('setWikiPageSharing', { id: page.id, password: 'abc' }, seb), 400);
     const set = await call<any>('setWikiPageSharing', { id: page.id, password: 'sekret1' }, seb);
     assert.equal(set.has_password, true);
     assert.equal(JSON.stringify(set).includes('$2'), false);
     const loaded = await call<any>('getWikiPageById', page.id, seb);
     assert.equal('share_password_hash' in loaded, false);

     assert.deepEqual(await resolveShare(getDb(), share_token), { status: 'password', title: 'Tajne' });
     assert.equal(await verifySharePassword(getDb(), share_token, 'zle'), null);
     const cookie = await verifySharePassword(getDb(), share_token, 'sekret1');
     assert.equal(typeof cookie, 'string');
     assert.equal((await resolveShare(getDb(), share_token, { cookie: cookie as string })).status, 'ok');
     assert.equal((await resolveShare(getDb(), share_token, { cookie: 'x'.repeat(43) })).status, 'password');

     await call('setWikiPageSharing', { id: page.id, password: 'inne-haslo' }, seb);
     assert.equal((await resolveShare(getDb(), share_token, { cookie: cookie as string })).status, 'password');
     await call('setWikiPageSharing', { id: page.id, password: null }, seb);
     assert.equal(await openTitle(share_token), 'Tajne');
});

test('password attempts are throttled per link', async () => {
     const seb = await createUser();
     const board = await createBoard(seb);
     const page = await call<any>('createWikiBoardPage', { title: 'Limit', board_id: board.id }, seb);
     const { share_token } = await call<any>('setWikiPageSharing', { id: page.id, enabled: true, password: 'dobre-haslo' }, seb);
     for (let i = 0; i < 10; i++) assert.equal(await verifySharePassword(getDb(), share_token, `zle${i}`), null);
     assert.equal(await verifySharePassword(getDb(), share_token, 'dobre-haslo'), 'limited');
});

test('subpages open through the link only when included, and only descendants', async () => {
     const seb = await createUser();
     const board = await createBoard(seb);
     const root = await call<any>('createWikiBoardPage', { title: 'Root', board_id: board.id }, seb);
     const child = await call<any>('createWikiBoardPage', { title: 'Child', board_id: board.id, parent_id: root.id }, seb);
     const grandchild = await call<any>('createWikiBoardPage', { title: 'Grandchild', board_id: board.id, parent_id: child.id }, seb);
     const other = await call<any>('createWikiBoardPage', { title: 'Other', board_id: board.id }, seb);
     const { share_token } = await call<any>('setWikiPageSharing', { id: root.id, enabled: true }, seb);

     const plain = await resolveShare(getDb(), share_token);
     assert.equal(plain.status === 'ok' && plain.tree.length, 0);
     assert.equal((await resolveShare(getDb(), share_token, { pageId: child.id })).status, 'not_found');

     await call('setWikiPageSharing', { id: root.id, include_children: true }, seb);
     const withTree = await resolveShare(getDb(), share_token);
     assert.deepEqual(withTree.status === 'ok' && withTree.tree.map((t) => t.title), ['Child', 'Grandchild']);
     const sub = await resolveShare(getDb(), share_token, { pageId: grandchild.id });
     assert.equal(sub.status === 'ok' && sub.page.title, 'Grandchild');
     assert.equal(sub.status === 'ok' && sub.root.title, 'Root');
     assert.equal((await resolveShare(getDb(), share_token, { pageId: other.id })).status, 'not_found');
     assert.equal((await resolveShare(getDb(), share_token, { pageId: 'not-a-uuid' })).status, 'not_found');
});

test('indexing and embedding flags, views, and a new link resets the counter', async () => {
     const seb = await createUser();
     const board = await createBoard(seb);
     const page = await call<any>('createWikiBoardPage', { title: 'Flagi', board_id: board.id }, seb);
     const on = await call<any>('setWikiPageSharing', { id: page.id, enabled: true }, seb);
     assert.equal(on.allow_indexing, false);
     assert.equal(on.allow_embed, false);
     const flags = await call<any>('setWikiPageSharing', { id: page.id, allow_indexing: true, allow_embed: true }, seb);
     const res = await resolveShare(getDb(), on.share_token);
     assert.equal(res.status === 'ok' && res.allowIndexing && res.allowEmbed, true);
     assert.equal(flags.views, 0);

     await recordShareView(getDb(), on.share_token);
     await recordShareView(getDb(), on.share_token);
     const counted = await call<any>('getWikiShareSettings', page.id, seb);
     assert.equal(counted.views, 2);
     assert.ok(counted.last_viewed_at);
     const renewed = await call<any>('setWikiPageSharing', { id: page.id, regenerate: true }, seb);
     assert.equal(renewed.views, 0);
});

test('sending the link by e-mail validates addresses and records recipients', async () => {
     const seb = await createUser({ name: 'Seb' });
     const board = await createBoard(seb);
     const page = await call<any>('createWikiBoardPage', { title: 'Raport', board_id: board.id }, seb);
     const mails: Array<{ to: string; subject: string; text: string }> = [];
     const mailer: ShareMailer = async (m) => {
          mails.push(m);
          return m.to.startsWith('fail') ? { error: 'bounce' } : {};
     };
     const input = { pageId: page.id, sender: { id: seb.id, name: 'Seb', email: seb.email }, baseUrl: 'https://nokan.test' };

     await assert.rejects(sendShareLink(getDb(), { ...input, emails: ['a@b.pl'] }, mailer), /public link/);
     const { share_token } = await call<any>('setWikiPageSharing', { id: page.id, enabled: true, password: 'haslo123' }, seb);
     await assert.rejects(sendShareLink(getDb(), { ...input, emails: ['nie-email'] }, mailer), /Invalid e-mail/);
     await assert.rejects(sendShareLink(getDb(), { ...input, emails: Array.from({ length: 11 }, (_, i) => `x${i}@b.pl`) }, mailer), /At most/);

     const res = await sendShareLink(getDb(), { ...input, emails: ['Ola@Firma.pl', 'ola@firma.pl', 'fail@firma.pl'], note: 'Rzuć okiem' }, mailer);
     assert.deepEqual(res, { sent: ['ola@firma.pl'], failed: ['fail@firma.pl'] });
     assert.equal(mails.length, 2);
     assert.ok(mails[0].text.includes(`https://nokan.test/share/docs/${share_token}`));
     assert.ok(mails[0].text.includes('Rzuć okiem'));
     assert.ok(mails[0].text.includes('hasłem'));
     assert.ok(mails[0].subject.includes('Raport'));

     const settings = await call<any>('getWikiShareSettings', page.id, seb);
     assert.deepEqual(settings.recipients.map((r: { email: string }) => r.email), ['ola@firma.pl']);
});
