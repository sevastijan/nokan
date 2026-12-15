/**
 * Builds FA(3) invoice XML (schema "FA (3)" 1-0E) from {@link Fa3Invoice}:
 * VAT, advance (ZAL), settlement (ROZ) and correcting (KOR) invoices.
 * Totals are computed here from the lines: net summed per VAT rate, VAT from
 * that sum (not line by line), which is what Fakturownia does and what the
 * Ministry accepts. Validate the result with `validateFa3` before sending.
 *
 * @module ksef/fa3/build
 */

import type { Fa3AdvanceRef, Fa3Buyer, Fa3CorrectionEffect, Fa3Invoice, Fa3Line, Fa3PaymentMethod, Fa3VatRate } from './types';
import { formatAmount, fromScaled, percentOf, roundDiv, toScaled } from './money';
import { el, serialize, type XmlNode } from './xml';

/** Namespace of FA(3). */
export const FA3_NAMESPACE = 'http://crd.gov.pl/wzor/2025/06/25/13775/';

/** Where each rate's totals go: net field, VAT field (none for 0%/zw/np/oo) and the percentage. */
const RATE_FIELDS: Record<Fa3VatRate, { net: string; vat?: string; vatPln?: string; percent: number; order: number }> = {
     '23': { net: 'P_13_1', vat: 'P_14_1', vatPln: 'P_14_1W', percent: 23, order: 1 },
     '8': { net: 'P_13_2', vat: 'P_14_2', vatPln: 'P_14_2W', percent: 8, order: 2 },
     '5': { net: 'P_13_3', vat: 'P_14_3', vatPln: 'P_14_3W', percent: 5, order: 3 },
     '0 KR': { net: 'P_13_6_1', percent: 0, order: 4 },
     '0 WDT': { net: 'P_13_6_2', percent: 0, order: 5 },
     '0 EX': { net: 'P_13_6_3', percent: 0, order: 6 },
     zw: { net: 'P_13_7', percent: 0, order: 7 },
     'np I': { net: 'P_13_8', percent: 0, order: 8 },
     'np II': { net: 'P_13_9', percent: 0, order: 9 },
     oo: { net: 'P_13_10', percent: 0, order: 10 },
};

/** FA(3) codes of payment methods. */
const PAYMENT_CODES: Record<Fa3PaymentMethod, string> = { cash: '1', card: '2', voucher: '3', cheque: '4', credit: '5', transfer: '6', mobile: '7' };

/** Totals of one VAT rate, in grosze. */
export interface RateTotal {
     rate: Fa3VatRate;
     net: bigint;
     vat: bigint;
}

/** Invoice totals, in grosze. */
export interface Fa3Totals {
     byRate: RateTotal[];
     net: bigint;
     vat: bigint;
     gross: bigint;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** KSeF number (TNumerKSeF), simplified to its shape. */
const KSEF_NUMBER_RE = /^([0-9]{10}|M\d{9}|[A-Z]{3}\d{7})-\d{8}-[0-9A-F]{6}-?[0-9A-F]{6}-[0-9A-F]{2}$/;

/** FA(3) TypKorekty codes. */
const CORRECTION_EFFECT_CODES: Record<Fa3CorrectionEffect, string> = { original: '1', correction: '2', other: '3' };

/**
 * Net value of a line in grosze: the given `net`, else quantity x unit price rounded.
 *
 * @param line - Line.
 * @returns Net in grosze.
 */
export function lineNet(line: Fa3Line): bigint {
     if (line.net !== undefined) return toScaled(line.net, 2);
     const qty = toScaled(line.quantity, 6);
     const price = toScaled(line.unitNet, 8);
     // qty (10^6) x price (10^8) -> 10^14, back to 10^2 with half-up rounding
     const product = qty * price;
     const div = 10n ** 12n;
     const q = product / div;
     const r = product % div;
     const absR = r < 0n ? -r : r;
     return absR * 2n >= div ? (product < 0n ? q - 1n : q + 1n) : q;
}

/**
 * Sums lines per VAT rate; VAT is computed from each rate's net sum.
 *
 * @param lines - Invoice lines.
 * @returns Totals in grosze.
 */
export function computeTotals(lines: Fa3Line[]): Fa3Totals {
     const sums = new Map<Fa3VatRate, bigint>();
     for (const line of lines) sums.set(line.vatRate, (sums.get(line.vatRate) ?? 0n) + lineNet(line));
     return summarize([...sums.entries()].map(([rate, net]) => ({ rate, net, vat: percentOf(net, RATE_FIELDS[rate].percent) })));
}

/**
 * Orders per-rate totals as FA(3) lists them and adds them up.
 *
 * @param byRate - Totals per rate, each rate at most once.
 * @returns Invoice totals.
 */
function summarize(byRate: RateTotal[]): Fa3Totals {
     const sorted = [...byRate].sort((a, b) => RATE_FIELDS[a.rate].order - RATE_FIELDS[b.rate].order);
     const net = sorted.reduce((sum, r) => sum + r.net, 0n);
     const vat = sorted.reduce((sum, r) => sum + r.vat, 0n);
     return { byRate: sorted, net, vat, gross: net + vat };
}

/**
 * Per-rate difference `a - b`, over the rates of both.
 *
 * @param a - Minuend totals.
 * @param b - Subtrahend totals.
 * @returns Totals of the difference.
 */
function subtractTotals(a: RateTotal[], b: RateTotal[]): Fa3Totals {
     const out = new Map<Fa3VatRate, RateTotal>();
     for (const r of a) out.set(r.rate, { ...r });
     for (const r of b) {
          const cur = out.get(r.rate) ?? { rate: r.rate, net: 0n, vat: 0n };
          out.set(r.rate, { rate: r.rate, net: cur.net - r.net, vat: cur.vat - r.vat });
     }
     return summarize([...out.values()]);
}

/**
 * Totals of an advance invoice: the advance split over the order's VAT rates
 * in proportion to their gross value (the last rate takes the rounding rest),
 * VAT of each part computed from the gross amount: gross x rate / (100 + rate).
 *
 * @param orderLines - Lines of the order.
 * @param advanceGross - Gross advance, in grosze.
 * @returns Totals of the advance.
 * @throws When the order is worth nothing or less than the advance.
 */
export function advanceTotals(orderLines: Fa3Line[], advanceGross: bigint): Fa3Totals {
     const order = computeTotals(orderLines);
     if (order.gross <= 0n) throw new Error('The order must have a positive gross value');
     if (advanceGross <= 0n) throw new Error('The advance must be positive');
     if (advanceGross > order.gross) throw new Error('The advance exceeds the gross value of the order');
     let left = advanceGross;
     const parts = order.byRate.map((r, i) => {
          const gross = i === order.byRate.length - 1 ? left : roundDiv(advanceGross * (r.net + r.vat), order.gross);
          left -= gross;
          const percent = BigInt(RATE_FIELDS[r.rate].percent);
          const vat = roundDiv(gross * percent, 100n + percent);
          return { rate: r.rate, net: gross - vat, vat };
     });
     return summarize(parts);
}

/**
 * Totals of a settlement invoice: the whole sale minus the advances, per rate.
 *
 * @param lines - Lines of the whole sale.
 * @param advances - Settled advance invoices.
 * @returns Remaining totals.
 */
export function settlementTotals(lines: Fa3Line[], advances: Fa3AdvanceRef[]): Fa3Totals {
     const paid = advances.flatMap((a) => a.byRate.map((r) => ({ rate: r.rate, net: toScaled(r.net, 2), vat: toScaled(r.vat, 2) })));
     return subtractTotals(computeTotals(lines).byRate, paid);
}

/**
 * Totals of a correction: lines after minus lines before, per rate.
 *
 * @param before - Lines before the correction.
 * @param after - Lines after the correction.
 * @returns Totals of the difference.
 */
export function correctionTotals(before: Fa3Line[], after: Fa3Line[]): Fa3Totals {
     return subtractTotals(computeTotals(after).byRate, computeTotals(before).byRate);
}

/**
 * Totals an invoice states in P_13_x, P_14_x and P_15, by its kind.
 *
 * @param inv - Invoice.
 * @returns Totals in grosze.
 */
export function invoiceTotals(inv: Fa3Invoice): Fa3Totals {
     switch (inv.kind) {
          case 'VAT':
               return computeTotals(inv.lines);
          case 'ZAL':
               return advanceTotals(inv.orderLines, toScaled(inv.advanceGross, 2));
          case 'ROZ':
               return settlementTotals(inv.lines, inv.advances);
          case 'KOR':
               return correctionTotals(inv.linesBefore, inv.lines);
     }
}

/**
 * @param nip - NIP digits.
 * @returns Whether it has ten digits and a valid check digit.
 */
function validNip(nip: string): boolean {
     if (!/^\d{10}$/.test(nip)) return false;
     const w = [6, 5, 7, 2, 3, 4, 5, 6, 7];
     const sum = w.reduce((acc, x, i) => acc + x * Number(nip[i]), 0) % 11;
     return sum !== 10 && sum === Number(nip[9]);
}

/**
 * Checks what the schema cannot: NIP checksums, dates, exemption basis.
 *
 * @param inv - Invoice.
 * @throws With a readable message on the first problem.
 */
export function assertFa3Input(inv: Fa3Invoice): void {
     if (!['VAT', 'ZAL', 'ROZ', 'KOR'].includes(inv.kind)) throw new Error(`Invoice kind ${(inv as { kind: string }).kind} is not supported`);
     if (!inv.number.trim()) throw new Error('Invoice number is required');
     if (!DATE_RE.test(inv.issueDate)) throw new Error('issueDate must be YYYY-MM-DD');
     if (inv.saleDate && !DATE_RE.test(inv.saleDate)) throw new Error('saleDate must be YYYY-MM-DD');
     if (!validNip(inv.seller.nip)) throw new Error('Seller NIP is invalid');
     if (inv.buyer.id.type === 'nip' && !validNip(inv.buyer.id.nip)) throw new Error('Buyer NIP is invalid');
     const lines = allLines(inv);
     if (inv.kind === 'ZAL' && !inv.orderLines.length) throw new Error('An advance invoice needs the lines of the order');
     if ((inv.kind === 'VAT' || inv.kind === 'ROZ') && !inv.lines.length) throw new Error('An invoice needs at least one line');
     if (inv.kind === 'KOR' && !lines.length) throw new Error('A correction needs lines before or after the correction');
     for (const [i, line] of lines.entries()) {
          if (!line.name.trim()) throw new Error(`Line ${i + 1}: name is required`);
          if (!(line.vatRate in RATE_FIELDS)) throw new Error(`Line ${i + 1}: unknown VAT rate ${line.vatRate}`);
     }
     if (lines.some((l) => l.vatRate === 'zw') && !inv.annotations?.exemption?.text.trim()) throw new Error('A "zw" line needs the legal basis of the exemption');
     const currency = inv.currency ?? 'PLN';
     if (!/^[A-Z]{3}$/.test(currency)) throw new Error('currency must be an ISO 4217 code');
     if (currency !== 'PLN' && (inv.exchangeRate === undefined || inv.exchangeRate === null)) throw new Error('A foreign-currency invoice needs the NBP exchange rate');
     if (inv.payment?.dueDate && !DATE_RE.test(inv.payment.dueDate)) throw new Error('payment.dueDate must be YYYY-MM-DD');
     if (inv.payment?.paidOn && !DATE_RE.test(inv.payment.paidOn)) throw new Error('payment.paidOn must be YYYY-MM-DD');
     if (inv.kind === 'ROZ') {
          if (!inv.advances.length) throw new Error('A settlement invoice needs at least one advance invoice');
          for (const a of inv.advances) {
               if (!a.number.trim()) throw new Error('Advance invoice number is required');
               if (a.ksefNumber && !KSEF_NUMBER_RE.test(a.ksefNumber)) throw new Error(`Advance ${a.number}: KSeF number is invalid`);
               for (const r of a.byRate) if (!(r.rate in RATE_FIELDS)) throw new Error(`Advance ${a.number}: unknown VAT rate ${r.rate}`);
          }
     }
     if (inv.kind === 'KOR') {
          const c = inv.corrected;
          if (!c.number.trim()) throw new Error('Number of the corrected invoice is required');
          if (!DATE_RE.test(c.issueDate)) throw new Error('corrected.issueDate must be YYYY-MM-DD');
          if (c.ksefNumber && !KSEF_NUMBER_RE.test(c.ksefNumber)) throw new Error('KSeF number of the corrected invoice is invalid');
          if (inv.effect && !(inv.effect in CORRECTION_EFFECT_CODES)) throw new Error(`Unknown correction effect ${inv.effect}`);
     }
}

/**
 * @param inv - Invoice.
 * @returns Every line the invoice carries, whatever the field.
 */
function allLines(inv: Fa3Invoice): Fa3Line[] {
     switch (inv.kind) {
          case 'ZAL':
               return inv.orderLines;
          case 'KOR':
               return [...inv.linesBefore, ...inv.lines];
          default:
               return inv.lines;
     }
}

/**
 * @param flag - Boolean.
 * @returns FA(3) TWybor1_2: "1" yes, "2" no.
 */
const yesNo = (flag: boolean | undefined) => (flag ? '1' : '2');

/**
 * @param buyer - Buyer.
 * @returns Podmiot2 element.
 */
function buyerNode(buyer: Fa3Buyer): XmlNode {
     const id = buyer.id;
     const idChildren: XmlNode[] =
          id.type === 'nip'
               ? [el('NIP', id.nip)]
               : id.type === 'eu-vat'
                 ? [el('KodUE', id.countryCode), el('NrVatUE', id.vatNumber)]
                 : id.type === 'foreign'
                   ? [...(id.countryCode ? [el('KodKraju', id.countryCode)] : []), el('NrID', id.id)]
                   : [el('BrakID', '1')];
     const contact = buyer.email || buyer.phone ? el('DaneKontaktowe', [buyer.email ? el('Email', buyer.email) : null, buyer.phone ? el('Telefon', buyer.phone) : null]) : null;
     return el('Podmiot2', [
          el('DaneIdentyfikacyjne', [...idChildren, el('Nazwa', buyer.name)]),
          buyer.address ? el('Adres', [el('KodKraju', buyer.address.countryCode), el('AdresL1', buyer.address.line1), buyer.address.line2 ? el('AdresL2', buyer.address.line2) : null]) : null,
          contact,
          buyer.customerNumber ? el('NrKlienta', buyer.customerNumber) : null,
          el('JST', '2'),
          el('GV', '2'),
     ]);
}

/**
 * @param line - Line.
 * @param no - Row number (NrWierszaFa).
 * @param before - Whether it is a row "before the correction" (StanPrzed).
 * @returns FaWiersz element.
 */
function lineNode(line: Fa3Line, no: number, before = false): XmlNode {
     return el('FaWiersz', [
          el('NrWierszaFa', String(no)),
          el('P_7', line.name),
          line.pkwiu ? el('PKWiU', line.pkwiu) : null,
          el('P_8A', line.unit || 'szt.'),
          el('P_8B', fromScaled(toScaled(line.quantity, 6), 6)),
          el('P_9A', fromScaled(toScaled(line.unitNet, 8), 8, 2)),
          el('P_11', formatAmount(lineNet(line))),
          el('P_12', line.vatRate),
          line.gtu ? el('GTU', line.gtu) : null,
          before ? el('StanPrzed', '1') : null,
     ]);
}

/**
 * Invoice rows. An advance invoice has none (the order goes to Zamowienie); a
 * correction lists the rows before it, then the rows after it, numbered on.
 *
 * @param inv - Invoice.
 * @returns FaWiersz elements.
 */
function lineNodes(inv: Fa3Invoice): XmlNode[] {
     switch (inv.kind) {
          case 'ZAL':
               return [];
          case 'KOR':
               return [...inv.linesBefore.map((l, i) => lineNode(l, i + 1, true)), ...inv.lines.map((l, i) => lineNode(l, inv.linesBefore.length + i + 1))];
          default:
               return inv.lines.map((l, i) => lineNode(l, i + 1));
     }
}

/**
 * @param inv - Correcting invoice.
 * @returns PrzyczynaKorekty, TypKorekty and DaneFaKorygowanej.
 */
function correctionNodes(inv: Extract<Fa3Invoice, { kind: 'KOR' }>): XmlNode[] {
     const c = inv.corrected;
     return [
          inv.reason?.trim() ? el('PrzyczynaKorekty', inv.reason.trim()) : null,
          inv.effect ? el('TypKorekty', CORRECTION_EFFECT_CODES[inv.effect]) : null,
          el('DaneFaKorygowanej', [
               el('DataWystFaKorygowanej', c.issueDate),
               el('NrFaKorygowanej', c.number),
               ...(c.ksefNumber ? [el('NrKSeF', '1'), el('NrKSeFFaKorygowanej', c.ksefNumber)] : [el('NrKSeFN', '1')]),
          ]),
     ].filter((n): n is XmlNode => n !== null);
}

/**
 * @param a - Settled advance invoice.
 * @returns FakturaZaliczkowa element.
 */
function advanceRefNode(a: Fa3AdvanceRef): XmlNode {
     return el('FakturaZaliczkowa', a.ksefNumber ? [el('NrKSeFFaZaliczkowej', a.ksefNumber)] : [el('NrKSeFZN', '1'), el('NrFaZaliczkowej', a.number)]);
}

/**
 * @param lines - Lines of the order.
 * @returns Zamowienie element with the gross order value and its lines.
 */
function orderNode(lines: Fa3Line[]): XmlNode {
     const order = computeTotals(lines);
     return el('Zamowienie', [
          el('WartoscZamowienia', formatAmount(order.gross)),
          ...lines.map((line, i) =>
               el('ZamowienieWiersz', [
                    el('NrWierszaZam', String(i + 1)),
                    el('P_7Z', line.name),
                    line.pkwiu ? el('PKWiUZ', line.pkwiu) : null,
                    el('P_8AZ', line.unit || 'szt.'),
                    el('P_8BZ', fromScaled(toScaled(line.quantity, 6), 6)),
                    el('P_9AZ', fromScaled(toScaled(line.unitNet, 8), 8, 2)),
                    el('P_11NettoZ', formatAmount(lineNet(line))),
                    el('P_12Z', line.vatRate),
                    line.gtu ? el('GTUZ', line.gtu) : null,
               ]),
          ),
     ]);
}

/**
 * Builds the FA(3) XML of an invoice of any supported kind.
 *
 * @param inv - Invoice.
 * @returns XML text (UTF-8) and the totals it states.
 */
export function buildFa3(inv: Fa3Invoice): { xml: string; totals: Fa3Totals } {
     assertFa3Input(inv);
     const currency = inv.currency ?? 'PLN';
     const totals = invoiceTotals(inv);
     const rate = currency !== 'PLN' ? toScaled(inv.exchangeRate as string | number, 6) : null;
     const toPln = (grosze: bigint) => roundDiv(grosze * (rate as bigint), 1_000_000n);
     const ann = inv.annotations ?? {};
     const exemption = ann.exemption;
     const createdAt = (inv.createdAt ?? new Date()).toISOString().replace(/\.\d{3}Z$/, 'Z');

     const sumNodes: XmlNode[] = totals.byRate.flatMap(({ rate: r, net, vat }) => {
          const f = RATE_FIELDS[r];
          const nodes = [el(f.net, formatAmount(net))];
          if (f.vat) {
               nodes.push(el(f.vat, formatAmount(vat)));
               if (rate !== null && f.vatPln) nodes.push(el(f.vatPln, formatAmount(toPln(vat))));
          }
          return nodes;
     });

     const payment = inv.payment;
     const paymentNode = payment
          ? el('Platnosc', [
                 payment.paidOn ? el('Zaplacono', '1') : null,
                 payment.paidOn ? el('DataZaplaty', payment.paidOn) : null,
                 payment.dueDate && !payment.paidOn ? el('TerminPlatnosci', [el('Termin', payment.dueDate)]) : null,
                 payment.method ? el('FormaPlatnosci', PAYMENT_CODES[payment.method]) : null,
                 payment.bankAccount ? el('RachunekBankowy', [el('NrRB', payment.bankAccount.replace(/\s/g, '')), payment.bankName ? el('NazwaBanku', payment.bankName) : null]) : null,
            ])
          : null;

     const root = el(
          'Faktura',
          [
               el('Naglowek', [el('KodFormularza', 'FA', { kodSystemowy: 'FA (3)', wersjaSchemy: '1-0E' }), el('WariantFormularza', '3'), el('DataWytworzeniaFa', createdAt), el('SystemInfo', inv.systemInfo ?? 'Nokan')]),
               el('Podmiot1', [
                    el('DaneIdentyfikacyjne', [el('NIP', inv.seller.nip), el('Nazwa', inv.seller.name)]),
                    el('Adres', [el('KodKraju', inv.seller.address.countryCode), el('AdresL1', inv.seller.address.line1), inv.seller.address.line2 ? el('AdresL2', inv.seller.address.line2) : null]),
                    inv.seller.email || inv.seller.phone ? el('DaneKontaktowe', [inv.seller.email ? el('Email', inv.seller.email) : null, inv.seller.phone ? el('Telefon', inv.seller.phone) : null]) : null,
               ]),
               buyerNode(inv.buyer),
               el('Fa', [
                    el('KodWaluty', currency),
                    el('P_1', inv.issueDate),
                    inv.placeOfIssue ? el('P_1M', inv.placeOfIssue) : null,
                    el('P_2', inv.number),
                    inv.saleDate && inv.saleDate !== inv.issueDate ? el('P_6', inv.saleDate) : null,
                    ...sumNodes,
                    el('P_15', formatAmount(totals.gross)),
                    el('Adnotacje', [
                         el('P_16', yesNo(ann.cashMethod)),
                         el('P_17', yesNo(ann.selfBilling)),
                         el('P_18', yesNo(ann.reverseCharge)),
                         el('P_18A', yesNo(ann.splitPayment)),
                         el('Zwolnienie', exemption ? [el('P_19', '1'), el({ law: 'P_19A', directive: 'P_19B', other: 'P_19C' }[exemption.basis], exemption.text)] : [el('P_19N', '1')]),
                         el('NoweSrodkiTransportu', [el('P_22N', '1')]),
                         el('P_23', '2'),
                         el('PMarzy', [el('P_PMarzyN', '1')]),
                    ]),
                    el('RodzajFaktury', inv.kind),
                    ...(inv.kind === 'KOR' ? correctionNodes(inv) : []),
                    ...(inv.notes ?? []).map((n) => el('DodatkowyOpis', [el('Klucz', n.key), el('Wartosc', n.value)])),
                    ...(inv.kind === 'ROZ' ? inv.advances.map(advanceRefNode) : []),
                    ...lineNodes(inv),
                    paymentNode,
                    inv.kind === 'ZAL' ? orderNode(inv.orderLines) : null,
               ]),
          ],
          { xmlns: FA3_NAMESPACE },
     );

     return { xml: `<?xml version="1.0" encoding="UTF-8"?>\n${serialize(root)}\n`, totals };
}
