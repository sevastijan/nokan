/**
 * KSeF KOD I verification link (NG-50, F2 part 3).
 *
 * @module tests/ksef/qr
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { invoiceHashBase64Url, invoiceVerificationUrl } from '../../packages/ksef/src';

test('hash is SHA-256 of the file in Base64URL without padding', () => {
     const xml = '<Faktura>ąę</Faktura>';
     const expected = createHash('sha256').update(Buffer.from(xml, 'utf8')).digest('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
     assert.equal(invoiceHashBase64Url(xml), expected);
     assert.equal(invoiceHashBase64Url(Buffer.from(xml, 'utf8')), expected);
});

test('link follows the documented shape with DD-MM-YYYY and the environment host', () => {
     const xml = '<Faktura/>';
     const url = invoiceVerificationUrl({ environment: 'test', sellerNip: '1111111111', issueDate: '2026-02-01', xml });
     assert.equal(url, `https://qr-test.ksef.mf.gov.pl/invoice/1111111111/01-02-2026/${invoiceHashBase64Url(xml)}`);
     assert.ok(invoiceVerificationUrl({ environment: 'prod', sellerNip: '1111111111', issueDate: '2026-02-01', xml }).startsWith('https://qr.ksef.mf.gov.pl/invoice/'));
});

test('malformed NIP or date is refused', () => {
     assert.throws(() => invoiceVerificationUrl({ environment: 'test', sellerNip: '111-111-11-11', issueDate: '2026-02-01', xml: 'x' }));
     assert.throws(() => invoiceVerificationUrl({ environment: 'test', sellerNip: '1111111111', issueDate: '01-02-2026', xml: 'x' }));
});
