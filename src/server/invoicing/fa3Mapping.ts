/**
 * Maps a stored invoice (with its seller, lines, the invoice it corrects and
 * the advances it settles) to the FA(3) builder input of `@nokan/ksef`.
 *
 * Conventions of the stored data:
 * - ZAL: the lines are the lines of the order; gross_total is the advance received.
 * - ROZ: the lines are the whole sale; the settled advances come from invoice_advance_links.
 * - KOR: the lines are the full state after the correction; the lines of the
 *   corrected invoice are the state before it.
 *
 * @module server/invoicing/fa3Mapping
 */

import { advanceTotals, formatAmount, toScaled, type Fa3Buyer, type Fa3Invoice, type Fa3InvoiceBase, type Fa3Line, type Fa3PaymentMethod, type Fa3VatRate } from '@nokan/ksef';

/** Decimal as Prisma returns it, or a plain value. */
type Dec = { toString(): string } | string | number;

/** Stored invoice line, as far as FA(3) needs it. */
export interface StoredLine {
     position: number;
     name: string;
     quantity: Dec;
     unit: string;
     unit_net: Dec;
     net: Dec;
     vat_rate: string;
     pkwiu?: string | null;
     gtu?: string | null;
}

/** Stored seller, as far as FA(3) needs it. */
export interface StoredSeller {
     name: string;
     nip: string;
     address_line1: string;
     address_line2: string | null;
     country_code: string;
     email: string | null;
     phone: string | null;
     bank_account: string | null;
     bank_name: string | null;
}

/** An invoice referenced by another one (corrected invoice or settled advance). */
export interface StoredRef {
     number: string | null;
     issue_date: Date | null;
     ksef_number: string | null;
     gross_total: Dec;
     invoice_lines: StoredLine[];
}

/** Stored invoice with what the mapping reads. */
export interface StoredInvoice {
     id: string;
     kind: string;
     number: string | null;
     issue_date: Date | null;
     sale_date: Date | null;
     due_date: Date | null;
     payment_method: string;
     currency: string;
     exchange_rate: Dec | null;
     buyer_name: string;
     buyer_nip: string | null;
     buyer_address_line1: string | null;
     buyer_address_line2: string | null;
     buyer_country: string;
     buyer_email: string | null;
     buyer_is_company: boolean;
     gross_total: Dec;
     correction_reason: string | null;
     notes: string | null;
     paid_at: Date | null;
     created_at?: Date;
     invoice_sellers: StoredSeller;
     invoice_lines: StoredLine[];
     corrects?: StoredRef | null;
     advances_used?: Array<{ advance_invoice: StoredRef }>;
}

/** EU member states other than Poland (VAT number prefixes; Greece uses EL). */
const EU = new Set(['AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'EL', 'ES', 'FI', 'FR', 'HR', 'HU', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PT', 'RO', 'SE', 'SI', 'SK', 'XI']);

const RATES = new Set<Fa3VatRate>(['23', '8', '5', '0 KR', '0 WDT', '0 EX', 'zw', 'oo', 'np I', 'np II']);

const PAYMENT: Record<string, Fa3PaymentMethod | null> = { transfer: 'transfer', cash: 'cash', card: 'card', other: null };

/**
 * @param d - Date column.
 * @returns "YYYY-MM-DD" or null.
 */
const ymd = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

/**
 * @param line - Stored line.
 * @returns Builder line.
 * @throws When the VAT rate is not an FA(3) code.
 */
export function toFa3Line(line: StoredLine): Fa3Line {
     if (!RATES.has(line.vat_rate as Fa3VatRate)) throw new Error(`Line ${line.position}: VAT rate ${line.vat_rate} is not an FA(3) code`);
     return {
          name: line.name,
          unit: line.unit,
          quantity: line.quantity.toString(),
          unitNet: line.unit_net.toString(),
          net: line.net.toString(),
          vatRate: line.vat_rate as Fa3VatRate,
          pkwiu: line.pkwiu ?? null,
          gtu: line.gtu ?? null,
     };
}

/**
 * @param lines - Stored lines.
 * @returns Builder lines in position order.
 */
const toLines = (lines: StoredLine[]) => [...lines].sort((a, b) => a.position - b.position).map(toFa3Line);

/**
 * How the buyer is identified: a Polish company by NIP, an EU company by its
 * VAT number, another company by its tax id, a consumer without an id.
 *
 * @param inv - Invoice.
 * @returns Builder buyer.
 */
export function toFa3Buyer(inv: StoredInvoice): Fa3Buyer {
     const country = (inv.buyer_country || 'PL').toUpperCase();
     const taxId = inv.buyer_nip?.replace(/[\s-]/g, '') ?? '';
     let id: Fa3Buyer['id'] = { type: 'none' };
     if (inv.buyer_is_company && taxId) {
          if (country === 'PL') id = { type: 'nip', nip: taxId.replace(/^PL/i, '') };
          else if (EU.has(country)) id = { type: 'eu-vat', countryCode: country, vatNumber: taxId.replace(new RegExp(`^${country}`, 'i'), '') };
          else id = { type: 'foreign', countryCode: country, id: taxId };
     }
     return {
          id,
          name: inv.buyer_name,
          address: inv.buyer_address_line1 ? { countryCode: country, line1: inv.buyer_address_line1, line2: inv.buyer_address_line2 } : null,
          email: inv.buyer_email,
     };
}

/**
 * @param ref - Invoice that another one points to.
 * @param what - Name for errors.
 * @returns Its number and issue date.
 * @throws When the referenced invoice is still a draft.
 */
function refHeader(ref: StoredRef, what: string): { number: string; issueDate: string } {
     if (!ref.number || !ref.issue_date) throw new Error(`The ${what} is not issued`);
     return { number: ref.number, issueDate: ymd(ref.issue_date) as string };
}

/**
 * Maps a stored invoice to the FA(3) builder input.
 *
 * @param inv - Invoice with seller, lines and references.
 * @returns Builder input.
 * @throws When the invoice is a draft or its data cannot form a valid FA(3).
 */
export function toFa3Invoice(inv: StoredInvoice): Fa3Invoice {
     if (!inv.number || !inv.issue_date) throw new Error('A draft cannot be sent to KSeF');
     const s = inv.invoice_sellers;
     const method = PAYMENT[inv.payment_method] ?? null;
     const base: Fa3InvoiceBase = {
          number: inv.number,
          issueDate: ymd(inv.issue_date) as string,
          saleDate: ymd(inv.sale_date),
          currency: inv.currency,
          exchangeRate: inv.exchange_rate === null ? null : inv.exchange_rate.toString(),
          seller: { nip: s.nip, name: s.name, address: { countryCode: s.country_code, line1: s.address_line1, line2: s.address_line2 }, email: s.email, phone: s.phone },
          buyer: toFa3Buyer(inv),
          payment: {
               dueDate: inv.paid_at ? null : ymd(inv.due_date),
               paidOn: ymd(inv.paid_at),
               method,
               bankAccount: method === 'transfer' ? s.bank_account : null,
               bankName: method === 'transfer' ? s.bank_name : null,
          },
          notes: inv.notes?.trim() ? [{ key: 'Uwagi', value: inv.notes.trim() }] : [],
          createdAt: new Date(),
     };

     switch (inv.kind) {
          case 'VAT':
               return { ...base, kind: 'VAT', lines: toLines(inv.invoice_lines) };
          case 'ZAL':
               return { ...base, kind: 'ZAL', orderLines: toLines(inv.invoice_lines), advanceGross: inv.gross_total.toString() };
          case 'ROZ': {
               const advances = (inv.advances_used ?? []).map(({ advance_invoice: a }) => {
                    const head = refHeader(a, 'advance invoice');
                    const totals = advanceTotals(toLines(a.invoice_lines), toScaled(a.gross_total.toString(), 2));
                    return { number: head.number, ksefNumber: a.ksef_number, byRate: totals.byRate.map((r) => ({ rate: r.rate, net: formatAmount(r.net), vat: formatAmount(r.vat) })) };
               });
               return { ...base, kind: 'ROZ', lines: toLines(inv.invoice_lines), advances };
          }
          case 'KOR': {
               if (!inv.corrects) throw new Error('A correction must point to the corrected invoice');
               const head = refHeader(inv.corrects, 'corrected invoice');
               return {
                    ...base,
                    kind: 'KOR',
                    corrected: { ...head, ksefNumber: inv.corrects.ksef_number },
                    reason: inv.correction_reason,
                    effect: null,
                    linesBefore: toLines(inv.corrects.invoice_lines),
                    lines: toLines(inv.invoice_lines),
               };
          }
          default:
               throw new Error(`Unknown invoice kind ${inv.kind}`);
     }
}
