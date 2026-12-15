/**
 * Invoicing building blocks without a database: NIP checksum, numbering
 * patterns and periods, KSeF token encryption, access list (NG-50, F0).
 *
 * @module tests/invoicing/basics
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValidNip, normalizeNip } from '../../src/lib/nip';
import { formatNumber, nextNumber, periodKey, validatePattern } from '../../src/server/invoicing/numbering';
import { decryptKsefToken, encryptKsefToken } from '../../src/server/invoicing/crypto';
import { encryptSecret } from '../../src/server/outreach/crypto';
import { hasInvoicingAccess } from '../../src/server/invoicing/access';

process.env.NEXTAUTH_SECRET ??= 'test-secret-for-invoicing';

test('NIP: notation and checksum', () => {
     assert.equal(normalizeNip('PL 123-456-32-18'), '1234563218');
     assert.ok(isValidNip('123-456-32-18'));
     assert.ok(isValidNip('PL1234563218'));
     assert.ok(!isValidNip('1234563219'));
     assert.ok(!isValidNip('123456321'));
     assert.ok(!isValidNip('abcdefghij'));
});

test('numbering: patterns, periods, next number', () => {
     assert.equal(formatNumber('FV/{n}/{MM}/{YYYY}', 7, '2026-12-15'), 'FV/7/12/2026');
     assert.equal(formatNumber('{YY}-{n}', 1, '2027-01-02'), '27-1');
     assert.equal(periodKey('year', '2026-12-15'), '2026');
     assert.equal(periodKey('month', '2026-12-15'), '2026-12');
     assert.equal(periodKey('never', '2026-12-15'), 'all');

     assert.equal(validatePattern(' FV/{n}/{YYYY} ', 'year'), 'FV/{n}/{YYYY}');
     assert.throws(() => validatePattern('FV/{YYYY}', 'year'), /\{n\}/);
     assert.throws(() => validatePattern('FV/{n}', 'year'), /rok/);
     assert.throws(() => validatePattern('FV/{n}/{YYYY}', 'month'), /\{MM\}/);
     assert.throws(() => validatePattern('FV/{n}/{DD}/{YYYY}', 'year'), /\{DD\}/);
     assert.equal(validatePattern('FV/{n}', 'never'), 'FV/{n}');

     const series = { pattern: 'FV/{n}/{MM}/{YYYY}', reset_period: 'month', current_period: '2026-12', next_number: 5 };
     assert.deepEqual(nextNumber(series, '2026-12-31'), { sequence: 5, period: '2026-12', number: 'FV/5/12/2026' });
     assert.deepEqual(nextNumber(series, '2027-01-01'), { sequence: 1, period: '2027-01', number: 'FV/1/01/2027' });
     assert.throws(() => nextNumber(series, '2026-11-30'), /zamkniętym okresie/);
     assert.throws(() => nextNumber(series, '2026-13-01'), /data/i);
     assert.deepEqual(nextNumber({ ...series, current_period: null, next_number: 1 }, '2026-12-01').number, 'FV/1/12/2026');
});

test('KSeF token: round trip, own key separate from outreach', () => {
     const enc = encryptKsefToken('20261215-EC-ABCDEF0123-456789ABCD-EF|nip-1234563218|deadbeef');
     assert.notEqual(enc, encryptKsefToken('20261215-EC-ABCDEF0123-456789ABCD-EF|nip-1234563218|deadbeef'));
     assert.equal(decryptKsefToken(enc), '20261215-EC-ABCDEF0123-456789ABCD-EF|nip-1234563218|deadbeef');
     // A value encrypted by the outreach box does not open with the invoicing key
     assert.throws(() => decryptKsefToken(encryptSecret('x')));

     process.env.INVOICING_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString('base64');
     try {
          assert.throws(() => decryptKsefToken(enc));
          assert.equal(decryptKsefToken(encryptKsefToken('t')), 't');
     } finally {
          delete process.env.INVOICING_ENCRYPTION_KEY;
     }
});

test('access: only the listed accounts, OWNER role does not help', () => {
     const user = (email: string, role: 'OWNER' | 'MEMBER' = 'MEMBER') => ({ id: 'u', email, name: null, role });
     delete process.env.INVOICING_ALLOWED_EMAILS;
     assert.ok(hasInvoicingAccess(user('Seb@Nokode.eu')));
     assert.ok(!hasInvoicingAccess(user('kontakt@bloomity.app', 'OWNER')));
     assert.ok(!hasInvoicingAccess(null));

     process.env.INVOICING_ALLOWED_EMAILS = ' a@x.pl , b@x.pl ';
     try {
          assert.ok(hasInvoicingAccess(user('b@x.pl')));
          assert.ok(!hasInvoicingAccess(user('seb@nokode.eu')));
          process.env.INVOICING_ALLOWED_EMAILS = '';
          assert.ok(!hasInvoicingAccess(user('a@x.pl')));
     } finally {
          delete process.env.INVOICING_ALLOWED_EMAILS;
     }
});
