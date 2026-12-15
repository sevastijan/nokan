/**
 * Builds FA(3) invoice XML (schema "FA (3)" 1-0E) from {@link Fa3Invoice}.
 * Totals are computed here from the lines: net summed per VAT rate, VAT from
 * that sum (not line by line), which is what Fakturownia does and what the
 * Ministry accepts. Validate the result with `validateFa3` before sending.
 *
 * @module ksef/fa3/build
 */

import type { Fa3Buyer, Fa3Invoice, Fa3Line, Fa3PaymentMethod, Fa3VatRate } from './types';
import { formatAmount, fromScaled, percentOf, toScaled } from './money';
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
     const byRate = [...sums.entries()]
          .sort(([a], [b]) => RATE_FIELDS[a].order - RATE_FIELDS[b].order)
          .map(([rate, net]) => ({ rate, net, vat: percentOf(net, RATE_FIELDS[rate].percent) }));
     const net = byRate.reduce((s, r) => s + r.net, 0n);
     const vat = byRate.reduce((s, r) => s + r.vat, 0n);
     return { byRate, net, vat, gross: net + vat };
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
     if (inv.kind !== 'VAT') throw new Error(`Invoice kind ${inv.kind} is not supported yet`);
     if (!inv.number.trim()) throw new Error('Invoice number is required');
     if (!DATE_RE.test(inv.issueDate)) throw new Error('issueDate must be YYYY-MM-DD');
     if (inv.saleDate && !DATE_RE.test(inv.saleDate)) throw new Error('saleDate must be YYYY-MM-DD');
     if (!validNip(inv.seller.nip)) throw new Error('Seller NIP is invalid');
     if (inv.buyer.id.type === 'nip' && !validNip(inv.buyer.id.nip)) throw new Error('Buyer NIP is invalid');
     if (!inv.lines.length) throw new Error('An invoice needs at least one line');
     for (const [i, line] of inv.lines.entries()) {
          if (!line.name.trim()) throw new Error(`Line ${i + 1}: name is required`);
          if (!(line.vatRate in RATE_FIELDS)) throw new Error(`Line ${i + 1}: unknown VAT rate ${line.vatRate}`);
     }
     if (inv.lines.some((l) => l.vatRate === 'zw') && !inv.annotations?.exemption?.text.trim()) throw new Error('A "zw" line needs the legal basis of the exemption');
     const currency = inv.currency ?? 'PLN';
     if (!/^[A-Z]{3}$/.test(currency)) throw new Error('currency must be an ISO 4217 code');
     if (currency !== 'PLN' && (inv.exchangeRate === undefined || inv.exchangeRate === null)) throw new Error('A foreign-currency invoice needs the NBP exchange rate');
     if (inv.payment?.dueDate && !DATE_RE.test(inv.payment.dueDate)) throw new Error('payment.dueDate must be YYYY-MM-DD');
     if (inv.payment?.paidOn && !DATE_RE.test(inv.payment.paidOn)) throw new Error('payment.paidOn must be YYYY-MM-DD');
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
 * Builds the FA(3) XML of a VAT invoice.
 *
 * @param inv - Invoice.
 * @returns XML text (UTF-8) and the totals it states.
 */
export function buildFa3(inv: Fa3Invoice): { xml: string; totals: Fa3Totals } {
     assertFa3Input(inv);
     const currency = inv.currency ?? 'PLN';
     const totals = computeTotals(inv.lines);
     const rate = currency !== 'PLN' ? toScaled(inv.exchangeRate as string | number, 6) : null;
     const toPln = (grosze: bigint) => {
          const product = grosze * (rate as bigint);
          const div = 1_000_000n;
          const q = product / div;
          return (product % div) * 2n >= div ? q + 1n : q;
     };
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
                    ...(inv.notes ?? []).map((n) => el('DodatkowyOpis', [el('Klucz', n.key), el('Wartosc', n.value)])),
                    ...inv.lines.map((line, i) =>
                         el('FaWiersz', [
                              el('NrWierszaFa', String(i + 1)),
                              el('P_7', line.name),
                              line.pkwiu ? el('PKWiU', line.pkwiu) : null,
                              el('P_8A', line.unit || 'szt.'),
                              el('P_8B', fromScaled(toScaled(line.quantity, 6), 6)),
                              el('P_9A', fromScaled(toScaled(line.unitNet, 8), 8, 2)),
                              el('P_11', formatAmount(lineNet(line))),
                              el('P_12', line.vatRate),
                              line.gtu ? el('GTU', line.gtu) : null,
                         ]),
                    ),
                    paymentNode,
               ]),
          ],
          { xmlns: FA3_NAMESPACE },
     );

     return { xml: `<?xml version="1.0" encoding="UTF-8"?>\n${serialize(root)}\n`, totals };
}
