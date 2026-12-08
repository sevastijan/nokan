/**
 * Outreach building blocks without a database: secret encryption, MIME
 * messages, DNS checks, ID token parsing and the Gmail driver against a fake
 * Google API (NG-87).
 *
 * @module tests/outreach/mail-basics
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encryptSecret, decryptSecret } from '../../src/server/outreach/crypto';
import { buildRawEmail, encodeHeader, formatAddress } from '../../src/server/outreach/mime';
import { checkSenderDomain } from '../../src/server/outreach/dns';
import { emailFromIdToken } from '../../src/server/outreach/mailboxes';
import { GmailApiDriver, base64url } from '../../src/server/outreach/drivers/gmail';
import { MailboxAuthError } from '../../src/server/outreach/drivers/types';

process.env.NEXTAUTH_SECRET ??= 'test-secret-for-outreach';

test('secrets: round trip, random IV, tamper detection, explicit key', () => {
     const a = encryptSecret('1//refresh-token');
     const b = encryptSecret('1//refresh-token');
     assert.notEqual(a, b);
     assert.equal(decryptSecret(a), '1//refresh-token');
     const parts = a.split(':');
     parts[3] = Buffer.from('forged').toString('base64');
     assert.throws(() => decryptSecret(parts.join(':')));
     assert.throws(() => decryptSecret('plain'));

     process.env.OUTREACH_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
     try {
          const c = encryptSecret('x');
          assert.equal(decryptSecret(c), 'x');
          assert.throws(() => {
               delete process.env.OUTREACH_ENCRYPTION_KEY;
               decryptSecret(c);
          });
     } finally {
          delete process.env.OUTREACH_ENCRYPTION_KEY;
     }
});

test('mime: plain text UTF-8, encoded headers, threading and one-click unsubscribe', () => {
     assert.equal(encodeHeader('Hello'), 'Hello');
     assert.match(encodeHeader('Zażółć'), /^=\?UTF-8\?B\?/);
     assert.equal(formatAddress({ email: 'seb@heywesele.pl', name: 'Seb' }), '"Seb" <seb@heywesele.pl>');
     assert.throws(() => formatAddress({ email: 'a@b.pl', name: 'X\r\nBcc: evil@x.pl' }));

     const raw = buildRawEmail(
          {
               from: { email: 'seb@heywesele.pl', name: 'Sebastian Ślęczka' },
               to: { email: 'anna@sala.pl' },
               subject: 'Pytanie o współpracę',
               text: 'Dzień dobry,\nczy możemy przesłać ofertę?',
               inReplyTo: '<first@heywesele.pl>',
               references: ['<first@heywesele.pl>'],
               unsubscribeUrl: 'https://nokan.nkdlab.space/u/abc',
          },
          '<second@heywesele.pl>',
          new Date('2026-12-08T10:00:00Z'),
     );
     const [head, body] = raw.split('\r\n\r\n');
     assert.match(head, /^From: =\?UTF-8\?B\?.+\?= <seb@heywesele\.pl>/m);
     assert.match(head, /^Subject: =\?UTF-8\?B\?/m);
     assert.match(Buffer.from(/^Subject: =\?UTF-8\?B\?(.+)\?=$/m.exec(head)![1], 'base64').toString(), /^Re: Pytanie o współpracę$/);
     assert.match(head, /^In-Reply-To: <first@heywesele\.pl>$/m);
     assert.match(head, /^References: <first@heywesele\.pl>$/m);
     assert.match(head, /^List-Unsubscribe: <https:\/\/nokan\.nkdlab\.space\/u\/abc>$/m);
     assert.match(head, /^List-Unsubscribe-Post: List-Unsubscribe=One-Click$/m);
     assert.match(head, /^Content-Type: text\/plain; charset=UTF-8$/m);
     assert.equal(Buffer.from(body.replace(/\r\n/g, ''), 'base64').toString(), 'Dzień dobry,\r\nczy możemy przesłać ofertę?');
     assert.ok(body.split('\r\n').every((line) => line.length <= 76));
     assert.throws(() => buildRawEmail({ from: { email: 'a@b.pl' }, to: { email: 'c@d.pl' }, subject: 'x\nBcc: y', text: '' }, '<id@b.pl>'));
});

test('dns: SPF, DKIM and DMARC detection; missing DMARC blocks sending', async () => {
     const zone: Record<string, string[][]> = {
          'heywesele.pl': [['v=spf1 include:_spf.google.com ~all'], ['google-site-verification=x']],
          'google._domainkey.heywesele.pl': [['v=DKIM1;k=rsa;', 'p=MIIB']],
          'nokode.eu': [['v=spf1 include:_spf.google.com ~all']],
          '_dmarc.nokode.eu': [['v=DMARC1; p=none; rua=mailto:x@y.pl']],
     };
     const resolve = async (name: string) => {
          if (!zone[name]) throw Object.assign(new Error('ENODATA'), { code: 'ENODATA' });
          return zone[name];
     };
     const hw = await checkSenderDomain('heywesele.pl', ['google'], resolve);
     assert.deepEqual([hw.spf, hw.dkim, hw.dmarc, hw.ok], [true, true, false, false]);
     assert.match(hw.problems.join(' '), /_dmarc\.heywesele\.pl/);
     const nk = await checkSenderDomain('nokode.eu', ['google'], resolve);
     assert.deepEqual([nk.spf, nk.dkim, nk.dmarc, nk.dmarcPolicy, nk.ok], [true, false, true, 'none', true]);
});

test('id token: e-mail claim, unverified e-mail rejected', () => {
     const token = (payload: object) => `h.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.s`;
     assert.equal(emailFromIdToken(token({ email: 'Seb@HeyWesele.pl', email_verified: true })), 'seb@heywesele.pl');
     assert.throws(() => emailFromIdToken(token({ email: 'x@y.pl', email_verified: false })));
});

/**
 * Fake Google endpoints recording every call.
 *
 * @param handlers - Path prefix to response factory.
 * @returns fetch and the call log.
 */
function fakeFetch(handlers: Record<string, (url: URL, init?: RequestInit) => { status?: number; body: unknown }>) {
     const calls: Array<{ url: string; init?: RequestInit }> = [];
     const impl = async (input: string, init?: RequestInit) => {
          calls.push({ url: input, init });
          const url = new URL(input);
          const key = Object.keys(handlers).find((k) => `${url.host}${url.pathname}`.startsWith(k));
          if (!key) return new Response('{}', { status: 404 });
          const { status = 200, body } = handlers[key](url, init);
          return new Response(JSON.stringify(body), { status });
     };
     return { impl, calls };
}

test('gmail driver: refreshes once, sends base64url raw in the thread, reads new inbox mail', async () => {
     const { impl, calls } = fakeFetch({
          'oauth2.googleapis.com/token': () => ({ body: { access_token: 'at-1', expires_in: 3600 } }),
          'gmail.googleapis.com/gmail/v1/users/me/messages/send': (_u, init) => {
               const body = JSON.parse(String(init?.body));
               assert.equal(body.threadId, 'thread-9');
               const raw = Buffer.from(body.raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString();
               assert.match(raw, /^To: anna@sala\.pl$/m);
               return { body: { id: 'm-1', threadId: 'thread-9' } };
          },
          'gmail.googleapis.com/gmail/v1/users/me/profile': () => ({ body: { emailAddress: 'Seb@heywesele.pl', historyId: '100' } }),
          'gmail.googleapis.com/gmail/v1/users/me/history': () => ({ body: { history: [{ messagesAdded: [{ message: { id: 'in-1' } }, { message: { id: 'in-1' } }] }], historyId: '120' } }),
          'gmail.googleapis.com/gmail/v1/users/me/messages/in-1': () => ({
               body: {
                    id: 'in-1',
                    threadId: 'thread-9',
                    snippet: 'Tak, poproszę',
                    internalDate: '1796730000000',
                    payload: { headers: [{ name: 'From', value: 'Anna <Anna@Sala.pl>' }, { name: 'Subject', value: 'Re: Pytanie' }, { name: 'Auto-Submitted', value: 'no' }] },
               },
          }),
     });
     const driver = new GmailApiDriver({ clientId: 'id', clientSecret: 'secret' }, 'rt', 'seb@heywesele.pl', impl);
     const sent = await driver.send({ from: { email: 'seb@heywesele.pl' }, to: { email: 'anna@sala.pl' }, subject: 'Pytanie', text: 'Treść', threadId: 'thread-9' });
     assert.equal(sent.providerMessageId, 'm-1');
     assert.match(sent.rfcMessageId, /^<[0-9a-f]{32}@heywesele\.pl>$/);
     assert.deepEqual(await driver.verify(), { email: 'seb@heywesele.pl' });

     assert.deepEqual(await driver.fetchNew(null), { messages: [], cursor: '100' });
     const sync = await driver.fetchNew('100');
     assert.equal(sync.cursor, '120');
     assert.equal(sync.messages.length, 1);
     assert.equal(sync.messages[0].fromEmail, 'anna@sala.pl');
     assert.equal(sync.messages[0].threadId, 'thread-9');
     assert.equal(sync.messages[0].autoSubmitted, 'no');
     assert.equal(calls.filter((c) => c.url.includes('oauth2.googleapis.com')).length, 1, 'access token reused');
     assert.equal(calls.find((c) => c.url.includes('/messages/send'))?.init?.headers && (calls.find((c) => c.url.includes('/messages/send'))!.init!.headers as Record<string, string>).authorization, 'Bearer at-1');
});

test('gmail driver: revoked refresh token is a MailboxAuthError', async () => {
     const { impl } = fakeFetch({ 'oauth2.googleapis.com/token': () => ({ status: 400, body: { error: 'invalid_grant' } }) });
     const driver = new GmailApiDriver({ clientId: 'id', clientSecret: 's' }, 'rt', 'a@b.pl', impl);
     await assert.rejects(driver.verify(), MailboxAuthError);
     assert.equal(base64url('a?b>'), 'YT9iPg');
});
