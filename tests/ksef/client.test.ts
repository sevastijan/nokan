/**
 * KSeF 2.0 client against the in-memory mock: token authentication with
 * RSA-OAEP, online session with AES-256-CBC, status polling, rejections,
 * UPO and HTTP errors (NG-50, F1-1..F1-3, F1-7).
 *
 * @module tests/ksef/client
 */

import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFa3, KsefApiError, KsefClient, KsefStatusError, KsefTimeoutError, validateFa3 } from '../../packages/ksef/src';
import { createMockKsef, type MockKsefOptions } from '../../packages/ksef/src/testing/mockKsef';
import { generateMockKeys } from './mockKeys';
import { sampleInvoice, SELLER_NIP } from './fixtures';

const TOKEN = '20261215-EC-0123456789-ABCDEF0123-45|nip-1234563218|0123456789abcdef';
let keys: { privateKeyPem: string; certificateBase64: string };

before(() => {
     keys = generateMockKeys();
});

/**
 * @param extra - Mock options to change.
 * @returns Mock and a client wired to it.
 */
function setup(extra: Partial<MockKsefOptions> = {}) {
     const mock = createMockKsef({ ...keys, nip: SELLER_NIP, token: TOKEN, validateInvoice: async (xml) => (await validateFa3(xml)).errors, ...extra });
     const client = new KsefClient({ environment: 'test', baseUrl: mock.baseUrl, fetch: mock.fetch, sleep: async () => {} });
     return { mock, client };
}

test('client: token auth, session, send, KSeF number, close, UPO', async () => {
     const { mock, client } = setup();
     const auth = await client.authenticateWithToken({ nip: SELLER_NIP, token: TOKEN });
     assert.match(auth.accessToken.token, /^access-/);
     const refreshed = await client.refreshAccessToken(auth.refreshToken.token);
     assert.match(refreshed.token, /^access-/);

     const session = await client.openOnlineSession(refreshed.token);
     assert.equal(session.key.key.length, 32);
     const { xml } = buildFa3(sampleInvoice());
     const sent = await client.sendInvoice(refreshed.token, session, xml);
     assert.equal(mock.invoices[0].xml, xml, 'mock decrypted exactly what was sent');
     assert.equal(sent.invoiceHash, mock.invoices[0].hash);

     const status = await client.waitForInvoice(refreshed.token, session.referenceNumber, sent.referenceNumber);
     assert.equal(status.status.code, 200);
     assert.match(status.ksefNumber ?? '', new RegExp(`^${SELLER_NIP}-\\d{8}-[0-9A-F]{6}-?[0-9A-F]{6}-[0-9A-F]{2}$`));

     await client.closeOnlineSession(refreshed.token, session.referenceNumber);
     assert.deepEqual(mock.closedSessions, [session.referenceNumber]);
     const sessionStatus = await client.getSessionStatus(refreshed.token, session.referenceNumber);
     assert.equal(sessionStatus.successfulInvoiceCount, 1);
     const upo = await client.getInvoiceUpo(refreshed.token, session.referenceNumber, sent.referenceNumber);
     assert.ok(upo.includes(status.ksefNumber as string));
});

test('client: wrong token ends with status 450, wrong NIP context too', async () => {
     const { client } = setup();
     await assert.rejects(client.authenticateWithToken({ nip: SELLER_NIP, token: 'not-the-token-0000000000' }), (e: unknown) => e instanceof KsefStatusError && e.code === 450);
     await assert.rejects(client.authenticateWithToken({ nip: '5260250995', token: TOKEN }), (e: unknown) => e instanceof KsefStatusError && e.code === 450);
});

test('client: rejected invoice (450) and duplicate (440) surface as status errors', async () => {
     const { client } = setup();
     const auth = await client.authenticateWithToken({ nip: SELLER_NIP, token: TOKEN });
     const token = auth.accessToken.token;
     const session = await client.openOnlineSession(token);

     const broken = buildFa3(sampleInvoice()).xml.replace('<P_12>23</P_12>', '<P_12>24</P_12>');
     const bad = await client.sendInvoice(token, session, broken);
     await assert.rejects(client.waitForInvoice(token, session.referenceNumber, bad.referenceNumber), (e: unknown) => e instanceof KsefStatusError && e.code === 450 && e.details.length > 0);

     const { xml } = buildFa3(sampleInvoice({ number: 'FV/2/12/2026' }));
     const first = await client.sendInvoice(token, session, xml);
     await client.waitForInvoice(token, session.referenceNumber, first.referenceNumber);
     const again = await client.sendInvoice(token, session, xml);
     await assert.rejects(client.waitForInvoice(token, session.referenceNumber, again.referenceNumber), (e: unknown) => e instanceof KsefStatusError && e.code === 440);
});

test('client: HTTP errors carry status, codes and Retry-After; polling times out', async () => {
     const { mock, client } = setup({ pendingPolls: 100 });
     mock.failNext(429, '30');
     await assert.rejects(client.authenticateWithToken({ nip: SELLER_NIP, token: TOKEN }), (e: unknown) => e instanceof KsefApiError && e.status === 429 && e.retryAfterSeconds === 30 && e.retryable);

     await assert.rejects(client.openOnlineSession('access-forged'), (e: unknown) => e instanceof KsefApiError && e.status === 401 && e.details[0].code === 21301 && !e.retryable);

     await assert.rejects(client.authenticateWithToken({ nip: SELLER_NIP, token: TOKEN }, { intervalMs: 1000, timeoutMs: 5000 }), (e: unknown) => e instanceof KsefTimeoutError);
});

test('client: errors never contain the KSeF token', async () => {
     const { client } = setup();
     try {
          await client.authenticateWithToken({ nip: SELLER_NIP, token: 'secret-token-abcdefghijklmnop' });
          assert.fail('should fail');
     } catch (e) {
          assert.ok(!String((e as Error).message).includes('secret-token'));
     }
});
