/**
 * Outreach mailboxes (NG-87): connecting through the OAuth code exchange,
 * listing without secrets, settings, health check, test e-mail, Google client.
 *
 * @module tests/db/outreach-mailboxes
 */

import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, getDb } from './harness';
import { connectGmailMailbox } from '../../src/server/outreach/mailboxes';
import { setMailboxDriverFactory, MailboxAuthError, type MailboxDriver } from '../../src/server/outreach/drivers';
import type { OutgoingEmail } from '../../src/server/outreach/mime';

useTestDatabase();
process.env.NEXTAUTH_SECRET ??= 'test-secret-for-outreach';
afterEach(() => setMailboxDriverFactory(null));

const GOOD_DNS = async (name: string) => {
     const zone: Record<string, string[][]> = {
          'heywesele.pl': [['v=spf1 include:_spf.google.com ~all']],
          'google._domainkey.heywesele.pl': [['v=DKIM1; p=abc']],
          '_dmarc.heywesele.pl': [['v=DMARC1; p=none;']],
     };
     if (!zone[name]) throw new Error('ENODATA');
     return zone[name];
};

/**
 * fetch answering Google's token endpoint with a refresh token and ID token.
 *
 * @param email - Address in the ID token.
 * @param scope - Granted scopes.
 * @returns fetch.
 */
function tokenFetch(email: string, scope = 'openid email https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly') {
     const idToken = `h.${Buffer.from(JSON.stringify({ email, email_verified: true })).toString('base64url')}.s`;
     return async () => new Response(JSON.stringify({ access_token: 'a', refresh_token: '1//rt', id_token: idToken, scope }), { status: 200 });
}

/**
 * Space with an owner (admin), a sender and a viewer.
 *
 * @returns Users and the space.
 */
async function setup() {
     const owner = await createUser({ role: 'OWNER' });
     const sender = await createUser();
     const viewer = await createUser();
     const ws = await call<any>('createOutreachWorkspace', { name: 'HeyWesele' }, owner);
     await call('addOutreachMember', { workspaceId: ws.id, email: sender.email, role: 'sender' }, owner);
     await call('addOutreachMember', { workspaceId: ws.id, email: viewer.email, role: 'viewer' }, owner);
     return { owner, sender, viewer, ws };
}

test('mailboxes: connect stores an encrypted token, re-connect updates the same row, list hides secrets', async () => {
     const { owner, viewer, ws } = await setup();
     const client = { clientId: 'x.apps.googleusercontent.com', clientSecret: 'secret' };
     const first = await connectGmailMailbox(getDb(), { workspaceId: ws.id, userId: owner.id, code: 'c', redirectUri: 'r', client }, { fetchImpl: tokenFetch('Seb@HeyWesele.pl'), resolveTxt: GOOD_DNS });
     assert.equal(first.email, 'seb@heywesele.pl');
     assert.equal(first.domain.ok, true);
     const again = await connectGmailMailbox(getDb(), { workspaceId: ws.id, userId: owner.id, code: 'c2', redirectUri: 'r', client }, { fetchImpl: tokenFetch('seb@heywesele.pl'), resolveTxt: GOOD_DNS });
     assert.equal(again.id, first.id);

     const row = await getDb().outreach_mailboxes.findUniqueOrThrow({ where: { id: first.id } });
     assert.match(row.credentials!, /^v1:/);
     assert.ok(!row.credentials!.includes('1//rt'));

     const list = await call<any[]>('getOutreachMailboxes', ws.id, viewer);
     assert.equal(list.length, 1);
     assert.equal(list[0].status, 'active');
     assert.equal(list[0].sent_last_24h, 0);
     assert.ok(!('credentials' in list[0]) && !('sync_cursor' in list[0]));

     // Missing gmail.send scope and missing DMARC
     await assert.rejects(connectGmailMailbox(getDb(), { workspaceId: ws.id, userId: owner.id, code: 'c', redirectUri: 'r', client }, { fetchImpl: tokenFetch('a@heywesele.pl', 'openid email'), resolveTxt: GOOD_DNS }), /gmail\.send/);
     const noDmarc = await connectGmailMailbox(getDb(), { workspaceId: ws.id, userId: owner.id, code: 'c', redirectUri: 'r', client }, { fetchImpl: tokenFetch('biuro@nodmarc.pl'), resolveTxt: async () => [['v=spf1 -all']] });
     assert.equal(noDmarc.domain.ok, false);
     const blocked = await getDb().outreach_mailboxes.findUniqueOrThrow({ where: { id: noDmarc.id } });
     assert.equal(blocked.status, 'error');
     assert.match(blocked.status_reason!, /DMARC/);
});

test('mailboxes: settings are validated and only admins change them', async () => {
     const { owner, sender, ws } = await setup();
     const mb = await getDb().outreach_mailboxes.create({ data: { workspace_id: ws.id, provider: 'gmail', email: 'seb@heywesele.pl', credentials: 'v1:x:y:z' } });

     await expectStatus(call('updateOutreachMailbox', { id: mb.id, data: { daily_limit: 40 } }, sender), 403);
     await call('updateOutreachMailbox', { id: mb.id, data: { display_name: 'Seb z HeyWesele', daily_limit: 40, window_start_hour: 9, window_end_hour: 15, signature: 'Seb\n+48 600 000 000', status: 'paused' } }, owner);
     const row = await getDb().outreach_mailboxes.findUniqueOrThrow({ where: { id: mb.id } });
     assert.deepEqual([row.display_name, row.daily_limit, row.window_start_hour, row.window_end_hour, row.status], ['Seb z HeyWesele', 40, 9, 15, 'paused']);

     for (const data of [{ daily_limit: 0 }, { daily_limit: 9999 }, { window_start_hour: 16, window_end_hour: 8 }, { status: 'error' }, { display_name: 'A <b>' }, { timezone: 'Mars/Base' }]) {
          await expectStatus(call('updateOutreachMailbox', { id: mb.id, data }, owner), 400);
     }
     await expectStatus(call('removeOutreachMailbox', mb.id, sender), 403);
     await call('removeOutreachMailbox', mb.id, owner);
     assert.equal(await getDb().outreach_mailboxes.count(), 0);
     const actions = (await call<any[]>('getOutreachAuditLog', ws.id, owner)).map((e) => e.action);
     assert.ok(actions.includes('mailbox.updated') && actions.includes('mailbox.removed'));
});

test('mailboxes: test e-mail goes to the caller; a revoked grant marks the mailbox disconnected', async () => {
     const { owner, ws } = await setup();
     const mb = await getDb().outreach_mailboxes.create({ data: { workspace_id: ws.id, provider: 'gmail', email: 'seb@heywesele.pl', credentials: 'v1:x:y:z', signature: 'Seb' } });
     const sent: OutgoingEmail[] = [];
     let revoked = false;
     const driver: MailboxDriver = {
          async send(mail) {
               if (revoked) throw new MailboxAuthError('revoked');
               sent.push(mail);
               return { providerMessageId: 'm', threadId: 't', rfcMessageId: '<m@heywesele.pl>' };
          },
          async fetchNew() {
               return { messages: [], cursor: '1' };
          },
          async verify() {
               if (revoked) throw new MailboxAuthError('revoked');
               return { email: 'seb@heywesele.pl' };
          },
          async listSendAs() {
               return [{ email: 'seb@heywesele.pl', name: null, isPrimary: true }, { email: 'kontakt@heywesele.pl', name: 'HeyWesele', isPrimary: false }];
          },
     };
     setMailboxDriverFactory(async () => driver);

     assert.deepEqual(await call('sendOutreachTestEmail', mb.id, owner), { sentTo: owner.email });
     assert.equal(sent[0].to.email, owner.email);
     assert.match(sent[0].text, /Seb$/);

     // "Send as" alias: only verified aliases, used as From of the test
     assert.equal((await call<any[]>('getOutreachMailboxAliases', mb.id, owner)).length, 2);
     await expectStatus(call('updateOutreachMailbox', { id: mb.id, data: { send_as: 'obcy@inna.pl' } }, owner), 400);
     await call('updateOutreachMailbox', { id: mb.id, data: { send_as: 'Kontakt@HeyWesele.pl' } }, owner);
     assert.equal((await call<any[]>('getOutreachMailboxes', ws.id, owner))[0].send_as, 'kontakt@heywesele.pl');
     await call('sendOutreachTestEmail', mb.id, owner);
     assert.equal(sent[1].from.email, 'kontakt@heywesele.pl');
     await call('updateOutreachMailbox', { id: mb.id, data: { send_as: null } }, owner);
     assert.equal((await getDb().outreach_mailboxes.findUniqueOrThrow({ where: { id: mb.id } })).send_as, null);

     revoked = true;
     await expectStatus(call('sendOutreachTestEmail', mb.id, owner), 400);
     assert.equal((await getDb().outreach_mailboxes.findUniqueOrThrow({ where: { id: mb.id } })).status, 'disconnected');
});

test('google client: owners only, secret stored encrypted and never returned', async () => {
     const { owner, sender } = await setup();
     await expectStatus(call('getOutreachGoogleClient', undefined, sender), 403);
     await expectStatus(call('saveOutreachGoogleClient', { clientId: 'x.apps.googleusercontent.com', clientSecret: 'GOCSPX-1234567890' }, sender), 403);
     assert.equal((await call<any>('getOutreachGoogleClient', undefined, owner)).configured, false);
     await expectStatus(call('saveOutreachGoogleClient', { clientId: 'not-a-client', clientSecret: 'GOCSPX-1234567890' }, owner), 400);
     await call('saveOutreachGoogleClient', { clientId: '123-abc.apps.googleusercontent.com', clientSecret: 'GOCSPX-1234567890' }, owner);
     const info = await call<any>('getOutreachGoogleClient', undefined, owner);
     assert.deepEqual([info.configured, info.source, info.clientId], [true, 'settings', '123-abc.apps.googleusercontent.com']);
     assert.match(info.redirectUri, /\/api\/outreach\/google\/callback$/);
     assert.ok(!JSON.stringify(info).includes('GOCSPX'));
     const stored = await getDb().app_settings.findUniqueOrThrow({ where: { key: 'outreach.google_client_secret' } });
     assert.ok(!stored.value.includes('GOCSPX'));
});
