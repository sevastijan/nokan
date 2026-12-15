/**
 * FA(3) advance (ZAL), settlement (ROZ) and correcting (KOR) invoices against
 * the pinned Ministry schema (NG-50, F1-5).
 *
 * @module tests/ksef/fa3-kinds
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advanceTotals, buildFa3, toScaled, validateFa3, type Fa3AdvanceInvoice, type Fa3CorrectionInvoice, type Fa3Line, type Fa3SettlementInvoice } from '../../packages/ksef/src';
import { SELLER_NIP, sampleInvoice } from './fixtures';

const KSEF_NO = `${SELLER_NIP}-20261210-0A1B2C-3D4E5F-AB`;

/** Order of 1500 net at 23% and 100 net at 8%: 1953.00 gross. */
const ORDER: Fa3Line[] = [
     { name: 'Wdrożenie systemu', unit: 'h', quantity: 10, unitNet: 150, vatRate: '23' },
     { name: 'Książka', quantity: 1, unitNet: 100, vatRate: '8' },
];

/**
 * @returns Header fields of the sample invoice, without its kind and lines.
 */
function base(): Omit<ReturnType<typeof sampleInvoice>, 'kind' | 'lines'> {
     const inv: Partial<ReturnType<typeof sampleInvoice>> = sampleInvoice({ annotations: {} });
     delete inv.kind;
     delete inv.lines;
     return inv as Omit<ReturnType<typeof sampleInvoice>, 'kind' | 'lines'>;
}

/**
 * @param xml - Invoice XML.
 * @returns Schema errors, empty when valid.
 */
async function schemaErrors(xml: string): Promise<string[]> {
     return (await validateFa3(xml)).errors;
}

/**
 * @param overrides - Fields to change.
 * @returns An advance invoice for half of {@link ORDER}.
 */
function advance(overrides: Partial<Fa3AdvanceInvoice> = {}): Fa3AdvanceInvoice {
     return { ...base(), kind: 'ZAL', number: 'FZ/1/12/2026', saleDate: '2026-12-10', orderLines: ORDER, advanceGross: '976.50', payment: { paidOn: '2026-12-10', method: 'transfer' }, ...overrides };
}

/**
 * @param overrides - Fields to change.
 * @returns A settlement invoice for {@link ORDER} after the advance above.
 */
function settlement(overrides: Partial<Fa3SettlementInvoice> = {}): Fa3SettlementInvoice {
     return {
          ...base(),
          kind: 'ROZ',
          number: 'FV/2/12/2026',
          lines: ORDER,
          advances: [
               {
                    number: 'FZ/1/12/2026',
                    ksefNumber: KSEF_NO,
                    byRate: [
                         { rate: '23', net: '750.00', vat: '172.50' },
                         { rate: '8', net: '50.00', vat: '4.00' },
                    ],
               },
          ],
          ...overrides,
     };
}

/**
 * @param overrides - Fields to change.
 * @returns A correction from 10 h to 8 h of the sample invoice.
 */
function correction(overrides: Partial<Fa3CorrectionInvoice> = {}): Fa3CorrectionInvoice {
     return {
          ...base(),
          kind: 'KOR',
          number: 'FK/1/12/2026',
          saleDate: null,
          corrected: { number: 'FV/1/12/2026', issueDate: '2026-12-10', ksefNumber: KSEF_NO },
          reason: 'Zmiana liczby godzin',
          effect: 'correction',
          linesBefore: [{ name: 'Usługa programistyczna', unit: 'h', quantity: 10, unitNet: 150, vatRate: '23' }],
          lines: [{ name: 'Usługa programistyczna', unit: 'h', quantity: 8, unitNet: 150, vatRate: '23' }],
          ...overrides,
     };
}

test('advance totals: split by gross order value, VAT from the gross amount', () => {
     const t = advanceTotals(ORDER, toScaled('976.50', 2));
     assert.deepEqual(
          t.byRate.map((r) => [r.rate, r.net, r.vat]),
          [
               ['23', 75000n, 17250n],
               ['8', 5000n, 400n],
          ],
     );
     assert.equal(t.gross, 97650n);
     // 100.00 on a single 23% line: VAT = 100 x 23 / 123 = 18.70
     const single = advanceTotals([ORDER[0]], 10000n);
     assert.deepEqual([single.net, single.vat], [8130n, 1870n]);
     // the last rate takes the rounding rest, so the parts always add up
     const odd = advanceTotals(ORDER, 33333n);
     assert.equal(odd.gross, 33333n);
     assert.throws(() => advanceTotals(ORDER, toScaled('2000', 2)), /exceeds/);
});

test('ZAL: advance invoice with the order passes the XSD', async () => {
     const { xml, totals } = buildFa3(advance());
     assert.deepEqual(await schemaErrors(xml), [], xml);
     assert.equal(totals.gross, 97650n);
     assert.match(xml, /<P_6>2026-12-10<\/P_6>/);
     assert.match(xml, /<P_13_1>750.00<\/P_13_1>\s*<P_14_1>172.50<\/P_14_1>\s*<P_13_2>50.00<\/P_13_2>\s*<P_14_2>4.00<\/P_14_2>\s*<P_15>976.50<\/P_15>/);
     assert.match(xml, /<RodzajFaktury>ZAL<\/RodzajFaktury>/);
     assert.doesNotMatch(xml, /<FaWiersz>/);
     assert.match(xml, /<Zamowienie>\s*<WartoscZamowienia>1953.00<\/WartoscZamowienia>\s*<ZamowienieWiersz>\s*<NrWierszaZam>1<\/NrWierszaZam>/);
     assert.match(xml, /<P_11NettoZ>1500.00<\/P_11NettoZ>\s*<P_12Z>23<\/P_12Z>/);
     // foreign currency advance validates too
     assert.deepEqual(await schemaErrors(buildFa3(advance({ currency: 'EUR', exchangeRate: '4.2345' })).xml), []);
});

test('ROZ: settlement shows the whole sale, totals what remains, links the advances', async () => {
     const { xml, totals } = buildFa3(settlement());
     assert.deepEqual(await schemaErrors(xml), [], xml);
     assert.equal(totals.gross, 97650n);
     assert.match(xml, /<P_13_1>750.00<\/P_13_1>\s*<P_14_1>172.50<\/P_14_1>\s*<P_13_2>50.00<\/P_13_2>\s*<P_14_2>4.00<\/P_14_2>\s*<P_15>976.50<\/P_15>/);
     assert.match(xml, /<RodzajFaktury>ROZ<\/RodzajFaktury>/);
     assert.match(xml, new RegExp(`<FakturaZaliczkowa>\\s*<NrKSeFFaZaliczkowej>${KSEF_NO}</NrKSeFFaZaliczkowej>`));
     assert.equal(xml.match(/<FaWiersz>/g)?.length, 2);
     assert.match(xml, /<P_11>1500.00<\/P_11>/);

     // advance issued outside KSeF, plus a second advance
     const outside = settlement({
          advances: [
               { number: 'FZ/1/11/2026', byRate: [{ rate: '23', net: '100.00', vat: '23.00' }] },
               { number: 'FZ/1/12/2026', ksefNumber: KSEF_NO, byRate: [{ rate: '23', net: '650.00', vat: '149.50' }] },
          ],
     });
     const res = buildFa3(outside);
     assert.deepEqual(await schemaErrors(res.xml), [], res.xml);
     assert.match(res.xml, /<FakturaZaliczkowa>\s*<NrKSeFZN>1<\/NrKSeFZN>\s*<NrFaZaliczkowej>FZ\/1\/11\/2026<\/NrFaZaliczkowej>/);
     assert.match(res.xml, /<P_13_1>750.00<\/P_13_1>\s*<P_14_1>172.50<\/P_14_1>\s*<P_13_2>100.00<\/P_13_2>\s*<P_14_2>8.00<\/P_14_2>/);
});

test('KOR: before/after rows, differences in the totals, corrected invoice data', async () => {
     const { xml, totals } = buildFa3(correction());
     assert.deepEqual(await schemaErrors(xml), [], xml);
     assert.equal(totals.gross, -36900n);
     assert.match(xml, /<P_13_1>-300.00<\/P_13_1>\s*<P_14_1>-69.00<\/P_14_1>\s*<P_15>-369.00<\/P_15>/);
     assert.match(xml, /<RodzajFaktury>KOR<\/RodzajFaktury>\s*<PrzyczynaKorekty>Zmiana liczby godzin<\/PrzyczynaKorekty>\s*<TypKorekty>2<\/TypKorekty>\s*<DaneFaKorygowanej>\s*<DataWystFaKorygowanej>2026-12-10<\/DataWystFaKorygowanej>\s*<NrFaKorygowanej>FV\/1\/12\/2026<\/NrFaKorygowanej>\s*<NrKSeF>1<\/NrKSeF>/);
     assert.match(xml, /<NrWierszaFa>1<\/NrWierszaFa>[\s\S]*?<StanPrzed>1<\/StanPrzed>\s*<\/FaWiersz>\s*<FaWiersz>\s*<NrWierszaFa>2<\/NrWierszaFa>/);
     assert.equal(xml.match(/<StanPrzed>/g)?.length, 1);

     // cancelling the whole invoice, original issued outside KSeF, rate changed on another line
     const variants = [
          correction({ lines: [], effect: 'original' }),
          correction({ corrected: { number: 'FV/9/2026', issueDate: '2026-09-30' }, reason: null, effect: null }),
          correction({ linesBefore: [{ name: 'Książka', quantity: 1, unitNet: 100, vatRate: '23' }], lines: [{ name: 'Książka', quantity: 1, unitNet: 100, vatRate: '5' }] }),
     ];
     for (const inv of variants) assert.deepEqual(await schemaErrors(buildFa3(inv).xml), [], inv.number);
     const cancel = buildFa3(variants[0]);
     assert.match(cancel.xml, /<P_15>-1845.00<\/P_15>/);
     assert.match(buildFa3(variants[1]).xml, /<NrKSeFN>1<\/NrKSeFN>/);
     const rateChange = buildFa3(variants[2]).xml;
     assert.match(rateChange, /<P_13_1>-100.00<\/P_13_1>\s*<P_14_1>-23.00<\/P_14_1>\s*<P_13_3>100.00<\/P_13_3>\s*<P_14_3>5.00<\/P_14_3>\s*<P_15>-18.00<\/P_15>/);
});

test('ZAL/ROZ/KOR: input checks', () => {
     assert.throws(() => buildFa3(advance({ orderLines: [] })), /lines of the order/);
     assert.throws(() => buildFa3(advance({ advanceGross: '0' })), /positive/);
     assert.throws(() => buildFa3(settlement({ advances: [] })), /at least one advance/);
     assert.throws(() => buildFa3(settlement({ advances: [{ number: 'FZ/1', ksefNumber: 'abc', byRate: [] }] })), /KSeF number/);
     assert.throws(() => buildFa3(correction({ linesBefore: [], lines: [] })), /lines before or after/);
     assert.throws(() => buildFa3(correction({ corrected: { number: 'FV/1', issueDate: '10.12.2026' } })), /corrected.issueDate/);
     assert.throws(() => buildFa3(correction({ corrected: { number: 'FV/1', issueDate: '2026-12-10', ksefNumber: '123' } })), /KSeF number of the corrected/);
});
