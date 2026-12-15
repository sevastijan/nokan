/**
 * Invoicing settings, numbering and immutability (NG-50, F0): only the
 * allowed account sees the module, the KSeF token never leaves the server,
 * numbers have no gaps under parallel issues, issued invoices cannot change.
 *
 * @module tests/db/invoicing
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useTestDatabase, call, expectStatus, createUser, getDb } from './harness';
import { allocateNumber, NUMBERING_TX_OPTIONS } from '../../src/server/invoicing/numbering';
import { decryptKsefToken } from '../../src/server/invoicing/crypto';

process.env.NEXTAUTH_SECRET ??= 'test-secret-for-invoicing';
delete process.env.INVOICING_ALLOWED_EMAILS;

useTestDatabase();

const SELLER = {
     name: 'INTR Sp. z o.o.',
     nip: 'PL 123-456-32-18',
     address_line1: 'ul. Testowa 1',
     address_line2: '30-001 Kraków',
     bank_account: '61 1090 1014 0000 0712 1981 2874',
     default_payment_days: 14,
     ksef_env: 'test',
};

const TOKEN = '20261215-EC-0123456789-ABCDEF0123-45|nip-1234563218|0123456789abcdef';

test('invoicing: hidden from everyone except the allowed account, OWNER included', async () => {
     const seb = await createUser({ email: 'seb@nokode.eu', role: 'OWNER' });
     const otherOwner = await createUser({ email: 'kontakt@bloomity.app', role: 'OWNER' });
     const member = await createUser({ role: 'MEMBER' });

     assert.deepEqual(await call('getInvoicingAccess', null, seb), { allowed: true });
     assert.deepEqual(await call('getInvoicingAccess', null, otherOwner), { allowed: false });
     for (const user of [otherOwner, member]) {
          await expectStatus(call('getInvoiceSeller', null, user), 404);
          await expectStatus(call('saveInvoiceSeller', SELLER, user), 404);
          await expectStatus(call('setInvoiceKsefToken', { token: TOKEN }, user), 404);
          await expectStatus(call('getInvoiceSeries', null, user), 404);
     }
     await expectStatus(call('getInvoiceSeller', null, null), 401);
});

test('invoicing: seller data, write-only KSeF token, token dropped on environment change', async () => {
     const seb = await createUser({ email: 'seb@nokode.eu' });
     assert.equal(await call('getInvoiceSeller', null, seb), null);
     await expectStatus(call('setInvoiceKsefToken', { token: TOKEN }, seb), 404);
     await expectStatus(call('saveInvoiceSeller', { ...SELLER, nip: '1234563219' }, seb), 400);
     await expectStatus(call('saveInvoiceSeller', { ...SELLER, bank_account: '123' }, seb), 400);
     await expectStatus(call('saveInvoiceSeller', { ...SELLER, ksef_env: 'live' }, seb), 400);

     const seller = await call<any>('saveInvoiceSeller', SELLER, seb);
     assert.equal(seller.nip, '1234563218');
     assert.equal(seller.bank_account, '61109010140000071219812874');
     assert.equal(seller.ksef_token_set, false);

     await expectStatus(call('setInvoiceKsefToken', { token: 'short' }, seb), 400);
     const withToken = await call<any>('setInvoiceKsefToken', { token: ` ${TOKEN} ` }, seb);
     assert.equal(withToken.ksef_token_set, true);
     assert.ok(!JSON.stringify(withToken).includes(TOKEN));
     assert.ok(!JSON.stringify(await call('getInvoiceSeller', null, seb)).includes('ksef_token_enc'));
     const row = await getDb().invoice_sellers.findFirstOrThrow();
     assert.ok(row.ksef_token_enc && !row.ksef_token_enc.includes(TOKEN));
     assert.equal(decryptKsefToken(row.ksef_token_enc), TOKEN);

     // Same environment keeps the token, a new one drops it
     assert.equal((await call<any>('saveInvoiceSeller', { ...SELLER, name: 'INTR' }, seb)).ksef_token_set, true);
     const demo = await call<any>('saveInvoiceSeller', { ...SELLER, ksef_env: 'demo' }, seb);
     assert.equal(demo.ksef_token_set, false);
     assert.equal(await getDb().invoice_sellers.count(), 1);

     await call('setInvoiceKsefToken', { token: TOKEN }, seb);
     assert.equal((await call<any>('clearInvoiceKsefToken', null, seb)).ksef_token_set, false);
});

test('invoicing: series rules, defaults, lock after first invoice', async () => {
     const seb = await createUser({ email: 'seb@nokode.eu' });
     await expectStatus(call('createInvoiceSeries', { name: 'FV', kind: 'VAT', pattern: 'FV/{n}/{YYYY}' }, seb), 404);
     const seller = await call<any>('saveInvoiceSeller', SELLER, seb);

     await expectStatus(call('createInvoiceSeries', { name: 'Bad', kind: 'VAT', pattern: 'FV/{n}', reset_period: 'year' }, seb), 400);
     const fv = await call<any>('createInvoiceSeries', { name: 'Faktury', kind: 'VAT', pattern: 'FV/{n}/{MM}/{YYYY}', reset_period: 'month', is_default: true }, seb);
     assert.match(fv.next_preview, /^FV\/1\/\d{2}\/\d{4}$/);
     await expectStatus(call('createInvoiceSeries', { name: 'Faktury', kind: 'VAT', pattern: 'X/{n}/{YYYY}' }, seb), 409);
     const fv2 = await call<any>('createInvoiceSeries', { name: 'Faktury 2', kind: 'VAT', pattern: 'F2/{n}/{YYYY}', is_default: true }, seb);
     const list = await call<any[]>('getInvoiceSeries', null, seb);
     assert.deepEqual(list.filter((s) => s.is_default).map((s) => s.id), [fv2.id]);

     await getDb().invoices.create({ data: { seller_id: seller.id, series_id: fv.id, buyer_name: 'Acme' } });
     await expectStatus(call('updateInvoiceSeries', { id: fv.id, data: { pattern: 'FA/{n}/{MM}/{YYYY}' } }, seb), 409);
     assert.equal((await call<any>('updateInvoiceSeries', { id: fv.id, data: { name: 'Sprzedaż', is_default: true } }, seb)).name, 'Sprzedaż');
     await expectStatus(call('deleteInvoiceSeries', fv.id, seb), 409);
     await call('deleteInvoiceSeries', fv2.id, seb);
     await expectStatus(call('deleteInvoiceSeries', 'nope', seb), 400);
});

test('numbering: 50 parallel issues get 1..50 without gaps; rollback leaves no gap; period reset', async () => {
     const seb = await createUser({ email: 'seb@nokode.eu' });
     await call('saveInvoiceSeller', SELLER, seb);
     const series = await call<any>('createInvoiceSeries', { name: 'FV', kind: 'VAT', pattern: 'FV/{n}/{YYYY}', reset_period: 'year' }, seb);
     const db = getDb();

     const numbers = await Promise.all(Array.from({ length: 50 }, () => db.$transaction((tx) => allocateNumber(tx, series.id, '2026-12-15'), NUMBERING_TX_OPTIONS)));
     assert.deepEqual(
          numbers.map((n) => n.sequence).sort((a, b) => a - b),
          Array.from({ length: 50 }, (_, i) => i + 1),
     );
     assert.equal(new Set(numbers.map((n) => n.number)).size, 50);

     await assert.rejects(
          db.$transaction(async (tx) => {
               await allocateNumber(tx, series.id, '2026-12-15');
               throw new Error('issue failed');
          }),
          /issue failed/,
     );
     const next = await db.$transaction((tx) => allocateNumber(tx, series.id, '2026-12-31'));
     assert.equal(next.number, 'FV/51/2026');

     assert.equal((await db.$transaction((tx) => allocateNumber(tx, series.id, '2027-01-02'))).number, 'FV/1/2027');
     await assert.rejects(db.$transaction((tx) => allocateNumber(tx, series.id, '2026-12-31')), /zamkniętym okresie/);
});

test('invoices: an issued invoice and its lines cannot change or be deleted', async () => {
     const seb = await createUser({ email: 'seb@nokode.eu' });
     const seller = await call<any>('saveInvoiceSeller', SELLER, seb);
     const db = getDb();
     const line = { position: 1, name: 'Usługa', quantity: 1, unit_net: 100, vat_rate: '23', net: 100, vat: 23, gross: 123 };

     const draft = await db.invoices.create({ data: { seller_id: seller.id, buyer_name: 'Acme', invoice_lines: { create: [line] } } });
     await db.invoices.update({ where: { id: draft.id }, data: { buyer_name: 'Acme SA' } });
     await assert.rejects(db.invoices.update({ where: { id: draft.id }, data: { status: 'issued' } }), /number|check/i);

     await db.invoices.update({ where: { id: draft.id }, data: { status: 'issued', number: 'FV/1/2026', issue_date: new Date('2026-12-15'), net_total: 100, vat_total: 23, gross_total: 123 } });
     await assert.rejects(db.invoices.update({ where: { id: draft.id }, data: { gross_total: 1 } }), /cannot be changed/);
     await assert.rejects(db.invoices.update({ where: { id: draft.id }, data: { buyer_name: 'Other' } }), /cannot be changed/);
     await assert.rejects(db.invoices.update({ where: { id: draft.id }, data: { status: 'draft' } }), /back to draft/);
     await assert.rejects(db.invoice_lines.updateMany({ where: { invoice_id: draft.id }, data: { net: 1 } }), /cannot be changed/);
     await assert.rejects(db.invoice_lines.create({ data: { ...line, position: 2, invoice_id: draft.id } }), /cannot be changed/);
     await assert.rejects(db.invoices.delete({ where: { id: draft.id } }), /cannot be deleted/);

     // Status, payment and KSeF state still move
     await db.invoices.update({ where: { id: draft.id }, data: { ksef_status: 'accepted', ksef_number: '1234563218-20261215-0123456789AB-CD', status: 'paid', paid_at: new Date() } });

     const other = await db.invoices.create({ data: { seller_id: seller.id, buyer_name: 'Beta', invoice_lines: { create: [line] } } });
     await db.invoices.delete({ where: { id: other.id } });
     assert.equal(await db.invoice_lines.count(), 1);
});

test('CRM: NIP is validated, stored as digits and can be cleared', async () => {
     const owner = await createUser({ role: 'OWNER' });
     await expectStatus(call('createCrmCompany', { name: 'Bad', nip: '1234563219' }, owner), 400);
     const acme = await call<any>('createCrmCompany', { name: 'Acme', nip: 'PL 123-456-32-18', billing_address: 'ul. A 1, Kraków' }, owner);
     assert.equal(acme.nip, '1234563218');
     assert.equal(acme.billing_country, 'PL');
     await expectStatus(call('updateCrmCompany', { id: acme.id, data: { billing_country: 'Polska' } }, owner), 400);
     assert.equal((await call<any>('updateCrmCompany', { id: acme.id, data: { nip: '', billing_country: 'de' } }, owner)).nip, null);
     assert.equal((await call<any>('getCrmCompanyById', acme.id, owner)).billing_country, 'DE');
});
