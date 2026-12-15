/**
 * XAdES test signer for the KSeF TEST environment, and the XAdES/token
 * flow of the client against the mock (NG-50, F1-8). The live run against
 * KSeF TEST is `npm run ksef:smoke`.
 *
 * @module tests/ksef/xades
 */

import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createVerify, X509Certificate } from 'node:crypto';
import { KsefClient, validateFa3 } from '../../packages/ksef/src';
import { createMockKsef } from '../../packages/ksef/src/testing/mockKsef';
import { personalTestCertificate, type SelfSignedCertificate } from '../../packages/ksef/src/testing/certificate';
import { authTokenRequestXml, signAuthTokenRequest } from '../../packages/ksef/src/testing/xades';
import { generateMockKeys } from './mockKeys';
import { SELLER_NIP } from './fixtures';

const DS = 'xmlns:ds="http://www.w3.org/2000/09/xmldsig#"';
let cert: SelfSignedCertificate;

before(() => {
     cert = personalTestCertificate(SELLER_NIP);
});

/**
 * @param xml - Document.
 * @param name - Prefixed element name.
 * @returns The element's text as written.
 */
function element(xml: string, name: string): string {
     const m = new RegExp(`<${name}(?: [^>]*)?>[\\s\\S]*?</${name}>`).exec(xml);
     assert.ok(m, `${name} missing`);
     return m[0];
}

test('XAdES: certificate names the NIP; enveloped digest, properties digest and signature verify', () => {
     assert.match(new X509Certificate(cert.certificatePem).subject, new RegExp(`serialNumber=TINPL-${SELLER_NIP}`));
     const challenge = '20261215-CR-0123456789-ABCDEF0123-45';
     const signed = signAuthTokenRequest({ challenge, nip: SELLER_NIP, ...cert, signingTime: new Date('2026-12-15T10:00:00Z') });
     const sha = (s: string) => createHash('sha256').update(s).digest('base64');
     const digests = [...signed.matchAll(/<ds:DigestValue>([^<]+)<\/ds:DigestValue>/g)].map((m) => m[1]);

     // [0] enveloped document, [1] SignedProperties (both in SignedInfo), [2] certificate (inside SignedProperties)
     assert.equal(digests[2], createHash('sha256').update(new X509Certificate(cert.certificatePem).raw).digest('base64'));
     assert.equal(digests[0], sha(authTokenRequestXml(challenge, SELLER_NIP)));
     // exclusive c14n declares xades on the apex and ds on every ds element (no ds ancestor in the subset)
     const props = element(signed, 'xades:SignedProperties')
          .replace('<xades:SignedProperties', '<xades:SignedProperties xmlns:xades="http://uri.etsi.org/01903/v1.3.2#"')
          .replace(/<ds:(\w+)/g, `<ds:$1 ${DS}`);
     assert.equal(digests[1], sha(props));

     // SignedInfo in exclusive c14n is the element with ds declared on it
     const signedInfo = element(signed, 'ds:SignedInfo').replace('<ds:SignedInfo>', `<ds:SignedInfo ${DS}>`);
     const value = /<ds:SignatureValue>([^<]+)</.exec(signed)?.[1] ?? '';
     assert.ok(createVerify('RSA-SHA256').update(signedInfo).verify(cert.certificatePem, value, 'base64'));
     assert.match(signed, /<SubjectIdentifierType>certificateSubject<\/SubjectIdentifierType><ds:Signature xmlns:ds=/);
});

test('client: XAdES auth, generated token waits for Active, single-use challenge', async () => {
     const keys = generateMockKeys();
     const mock = createMockKsef({ ...keys, nip: SELLER_NIP, token: 'unused', validateInvoice: async (xml) => (await validateFa3(xml)).errors, pendingPolls: 2 });
     const client = new KsefClient({ environment: 'test', baseUrl: mock.baseUrl, fetch: mock.fetch, sleep: async () => {} });

     const { challenge } = await client.getChallenge();
     const xadesAuth = await client.authenticateWithXades(signAuthTokenRequest({ challenge, nip: SELLER_NIP, ...cert }));
     const generated = await client.generateToken(xadesAuth.accessToken.token, { permissions: ['InvoiceWrite', 'InvoiceRead'], description: 'Nokan test' });
     assert.equal(await client.getTokenStatus(xadesAuth.accessToken.token, generated.referenceNumber), 'Pending');
     await client.waitForTokenActive(xadesAuth.accessToken.token, generated.referenceNumber);

     // a challenge is single-use
     await assert.rejects(client.authenticateWithXades(signAuthTokenRequest({ challenge, nip: SELLER_NIP, ...cert })), /authentication/);
     await assert.rejects(client.generateToken(xadesAuth.accessToken.token, { permissions: [], description: 'x' }), /400|walidacji/i);
});
