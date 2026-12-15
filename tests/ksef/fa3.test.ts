/**
 * FA(3) builder and XSD validation against the pinned Ministry schema
 * (NG-50, F1-4 and F1-6).
 *
 * @module tests/ksef/fa3
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFa3, computeTotals, formatAmount, lineNet, toScaled, validateFa3 } from '../../packages/ksef/src';
import { sampleInvoice } from './fixtures';

test('money: exact decimals and half-up rounding', () => {
     assert.equal(toScaled('12.345', 2), 1235n);
     assert.equal(toScaled('-12.345', 2), -1235n);
     assert.equal(toScaled(0.1 + 0.2, 2), 30n);
     assert.equal(formatAmount(5n), '0.05');
     assert.equal(formatAmount(-123456n), '-1234.56');
     assert.equal(lineNet({ name: 'x', quantity: '3', unitNet: '0.335', vatRate: '23' }), 101n);
     assert.equal(lineNet({ name: 'x', quantity: '1.5', unitNet: '10', net: '14.99', vatRate: '23' }), 1499n);
     assert.throws(() => toScaled('1,5', 2));
});

test('totals: VAT from the net sum per rate, not per line', () => {
     // 3 x 0.10 net at 23%: per line 0.02 each (0.06), from the sum 0.30 -> 0.07
     const totals = computeTotals([
          { name: 'a', quantity: 1, unitNet: '0.10', vatRate: '23' },
          { name: 'b', quantity: 1, unitNet: '0.10', vatRate: '23' },
          { name: 'c', quantity: 1, unitNet: '0.10', vatRate: '23' },
          { name: 'd', quantity: 2, unitNet: '50', vatRate: '8' },
     ]);
     assert.deepEqual(
          totals.byRate.map((r) => [r.rate, r.net, r.vat]),
          [
               ['23', 30n, 7n],
               ['8', 10000n, 800n],
          ],
     );
     assert.equal(totals.gross, 10837n);
});

test('FA(3): VAT invoice passes the Ministry XSD; escaping; totals in XML', async () => {
     const { xml, totals } = buildFa3(sampleInvoice());
     const result = await validateFa3(xml);
     assert.deepEqual(result, { valid: true, errors: [] });
     assert.match(xml, /<KodFormularza kodSystemowy="FA \(3\)" wersjaSchemy="1-0E">FA<\/KodFormularza>/);
     assert.match(xml, /<Nazwa>Acme &amp; Synowie &lt;SA&gt;<\/Nazwa>/);
     assert.match(xml, /<P_13_1>1500.00<\/P_13_1>\s*<P_14_1>345.00<\/P_14_1>\s*<P_13_7>99.99<\/P_13_7>\s*<P_15>1944.99<\/P_15>/);
     assert.match(xml, /<P_19>1<\/P_19>\s*<P_19A>art. 43/);
     assert.match(xml, /<NrRB>61109010140000071219812874<\/NrRB>/);
     assert.equal(totals.gross, 194499n);
});

test('FA(3): buyer variants, foreign currency, paid invoice all validate', async () => {
     const variants = [
          sampleInvoice({ buyer: { id: { type: 'none' }, name: 'Jan Kowalski' }, lines: [{ name: 'Usługa', quantity: 1, unitNet: 100, vatRate: '23' }], annotations: {} }),
          sampleInvoice({
               buyer: { id: { type: 'eu-vat', countryCode: 'DE', vatNumber: '123456789' }, name: 'GmbH', address: { countryCode: 'DE', line1: 'Str. 1', line2: '10115 Berlin' } },
               lines: [{ name: 'Software development', unit: 'h', quantity: 8, unitNet: 50, vatRate: 'np II' }],
               annotations: { reverseCharge: true },
               currency: 'EUR',
               exchangeRate: '4.2345',
          }),
          sampleInvoice({ currency: 'EUR', exchangeRate: '4.2345', lines: [{ name: 'Usługa', quantity: 1, unitNet: 100, vatRate: '23' }], annotations: {} }),
          sampleInvoice({ payment: { paidOn: '2026-12-15', method: 'card' }, lines: [{ name: 'Usługa', quantity: 1, unitNet: 100, vatRate: '8' }], annotations: {} }),
          sampleInvoice({ buyer: { id: { type: 'foreign', countryCode: 'US', id: '12-3456789' }, name: 'Inc.' }, lines: [{ name: 'Usługa', quantity: 1, unitNet: 100, vatRate: 'np II' }], annotations: {}, payment: null }),
     ];
     for (const inv of variants) {
          const { xml } = buildFa3(inv);
          const result = await validateFa3(xml);
          assert.deepEqual(result.errors, [], xml);
     }
     const { xml } = buildFa3(variants[2]);
     assert.match(xml, /<P_14_1>23.00<\/P_14_1>\s*<P_14_1W>97.39<\/P_14_1W>/);
});

test('FA(3): input checks the schema cannot make', () => {
     assert.throws(() => buildFa3(sampleInvoice({ seller: { ...sampleInvoice().seller, nip: '1234563219' } })), /Seller NIP/);
     assert.throws(() => buildFa3(sampleInvoice({ annotations: {} })), /legal basis/);
     assert.throws(() => buildFa3(sampleInvoice({ lines: [] })), /at least one line/);
     assert.throws(() => buildFa3(sampleInvoice({ currency: 'EUR' })), /exchange rate/);
     assert.throws(() => buildFa3(sampleInvoice({ issueDate: '15.12.2026' })), /issueDate/);
});

test('XSD validation rejects a broken document', async () => {
     const { xml } = buildFa3(sampleInvoice());
     const broken = xml.replace(/<P_2>[^<]*<\/P_2>\s*/, '');
     const result = await validateFa3(broken);
     assert.equal(result.valid, false);
     assert.ok(result.errors.some((e) => /P_2|P_6|expected/.test(e)), result.errors.join('\n'));
     assert.equal((await validateFa3(xml.replace('<P_12>23</P_12>', '<P_12>24</P_12>'))).valid, false);
});
