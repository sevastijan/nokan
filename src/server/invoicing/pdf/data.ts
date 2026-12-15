/**
 * Everything printed on an invoice PDF, loaded from the database into a plain
 * shape so the renderer has no database knowledge.
 *
 * @module server/invoicing/pdf/data
 */

import type { Prisma } from '@/generated/prisma/client';
import type { Db } from '@/server/db/client';
import type { InvoiceKind, InvoicePaymentMethod, InvoiceVatRate } from '@/app/types/invoicingTypes';
import { invoiceVerificationUrl, isKsefEnvironment } from '@nokan/ksef';

/** One printed line. */
export interface PdfLine {
     name: string;
     quantity: string;
     unit: string;
     unitNet: string;
     vatRate: InvoiceVatRate;
     net: string;
     vat: string;
     gross: string;
}

/** A party of the invoice. */
export interface PdfParty {
     name: string;
     nip: string | null;
     addressLine1: string | null;
     addressLine2: string | null;
     country: string;
     email: string | null;
     phone?: string | null;
}

/** Another invoice referred to (corrected invoice, settled advance). */
export interface PdfRef {
     number: string;
     issueDate: string;
     ksefNumber: string | null;
     gross?: string;
}

/** The whole printed invoice. */
export interface InvoicePdfData {
     kind: InvoiceKind;
     number: string;
     issueDate: string;
     saleDate: string | null;
     dueDate: string | null;
     paymentMethod: InvoicePaymentMethod;
     currency: string;
     paid: boolean;
     seller: PdfParty & { bankAccount: string | null; bankName: string | null };
     buyer: PdfParty;
     /** VAT/ROZ: sold lines; ZAL: the order; KOR: the state after correction. */
     lines: PdfLine[];
     /** KOR only: the state before correction. */
     linesBefore: PdfLine[];
     corrected: PdfRef | null;
     correctionReason: string | null;
     advances: PdfRef[];
     totals: { net: string; vat: string; gross: string };
     notes: string | null;
     /** KOD I link; null until the FA(3) XML exists. */
     ksefUrl: string | null;
     /** KSeF number; null prints "OFFLINE" under the code. */
     ksefNumber: string | null;
}

const PDF_INCLUDE = {
     invoice_sellers: true,
     invoice_lines: { orderBy: { position: 'asc' } },
     corrects: { include: { invoice_lines: { orderBy: { position: 'asc' } } } },
     advances_used: { include: { advance_invoice: true } },
} satisfies Prisma.invoicesInclude;

type PdfRow = Prisma.invoicesGetPayload<{ include: typeof PDF_INCLUDE }>;
type LineRow = PdfRow['invoice_lines'][number];

/**
 * @param value - Date column.
 * @returns "YYYY-MM-DD" or null.
 */
function ymd(value: Date | null): string | null {
     return value ? value.toISOString().slice(0, 10) : null;
}

/**
 * @param l - Line row.
 * @returns Printed line.
 */
function toPdfLine(l: LineRow): PdfLine {
     return {
          name: l.name,
          quantity: l.quantity.toString(),
          unit: l.unit,
          unitNet: l.unit_net.toString(),
          vatRate: l.vat_rate as InvoiceVatRate,
          net: l.net.toFixed(2),
          vat: l.vat.toFixed(2),
          gross: l.gross.toFixed(2),
     };
}

/**
 * Maps a loaded row. Pure, so tests can feed it rows directly.
 *
 * @param row - Invoice with seller, lines, corrected invoice and advances.
 * @returns Data to print.
 * @throws Error when the invoice is still a draft.
 */
export function toPdfData(row: PdfRow): InvoicePdfData {
     if (row.status === 'draft' || !row.number || !row.issue_date) throw new Error('Szkic nie ma jeszcze PDF');
     const seller = row.invoice_sellers;
     const issueDate = ymd(row.issue_date) as string;
     const ksefUrl =
          row.ksef_xml && isKsefEnvironment(seller.ksef_env)
               ? invoiceVerificationUrl({ environment: seller.ksef_env, sellerNip: seller.nip, issueDate, xml: row.ksef_xml })
               : null;
     return {
          kind: row.kind as InvoiceKind,
          number: row.number,
          issueDate,
          saleDate: ymd(row.sale_date),
          dueDate: ymd(row.due_date),
          paymentMethod: row.payment_method as InvoicePaymentMethod,
          currency: row.currency,
          paid: row.status === 'paid',
          seller: {
               name: seller.name,
               nip: seller.nip,
               addressLine1: seller.address_line1,
               addressLine2: seller.address_line2,
               country: seller.country_code,
               email: seller.email,
               phone: seller.phone,
               bankAccount: seller.bank_account,
               bankName: seller.bank_name,
          },
          buyer: {
               name: row.buyer_name,
               nip: row.buyer_nip,
               addressLine1: row.buyer_address_line1,
               addressLine2: row.buyer_address_line2,
               country: row.buyer_country,
               email: row.buyer_email,
          },
          lines: row.invoice_lines.map(toPdfLine),
          linesBefore: row.corrects ? row.corrects.invoice_lines.map(toPdfLine) : [],
          corrected: row.corrects ? { number: row.corrects.number ?? '', issueDate: ymd(row.corrects.issue_date) ?? '', ksefNumber: row.corrects.ksef_number } : null,
          correctionReason: row.correction_reason,
          advances: row.advances_used.map((a) => ({
               number: a.advance_invoice.number ?? '',
               issueDate: ymd(a.advance_invoice.issue_date) ?? '',
               ksefNumber: a.advance_invoice.ksef_number,
               gross: a.amount_gross.toFixed(2),
          })),
          totals: { net: row.net_total.toFixed(2), vat: row.vat_total.toFixed(2), gross: row.gross_total.toFixed(2) },
          notes: row.notes,
          ksefUrl,
          ksefNumber: row.ksef_number,
     };
}

/**
 * @param db - Prisma client.
 * @param id - Invoice id.
 * @returns Data to print, or null when there is no such invoice.
 */
export async function loadInvoicePdfData(db: Db, id: string): Promise<InvoicePdfData | null> {
     const row = await db.invoices.findUnique({ where: { id }, include: PDF_INCLUDE });
     return row ? toPdfData(row) : null;
}
