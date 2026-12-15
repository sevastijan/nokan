/**
 * Renders an issued invoice to an A4 PDF with the KSeF verification QR code
 * (KOD I). Uses pdf-lib with the Geist font embedded as a subset, so Polish
 * letters print correctly and the file stays small.
 *
 * @module server/invoicing/pdf/render
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PDFDocument, rgb, type PDFFont, type PDFPage, type RGB } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import QRCode from 'qrcode';
import { KSEF_QR_OFFLINE_LABEL } from '@nokan/ksef';
import { formatAmountPl, KIND_TITLES, PAYMENT_LABELS, VAT_RATE_SHORT } from '@/lib/invoicing/labels';
import type { InvoicePdfData, PdfLine, PdfParty } from './data';

const PAGE: [number, number] = [595.28, 841.89];
const MARGIN = 40;
const WIDTH = PAGE[0] - 2 * MARGIN;
const INK = rgb(0.07, 0.08, 0.09);
const MUTED = rgb(0.42, 0.44, 0.47);
const RULE = rgb(0.84, 0.85, 0.87);
const QR_SIZE = 92;

/** Table columns: header, width, right-aligned. Widths sum to {@link WIDTH}. */
const COLUMNS: ReadonlyArray<{ title: string; width: number; right: boolean }> = [
     { title: 'Lp.', width: 22, right: false },
     { title: 'Nazwa', width: 187, right: false },
     { title: 'Ilość', width: 44, right: true },
     { title: 'J.m.', width: 32, right: false },
     { title: 'Cena netto', width: 62, right: true },
     { title: 'VAT', width: 38, right: true },
     { title: 'Netto', width: 64, right: true },
     { title: 'Brutto', width: 66, right: true },
];

/** Font files, read once per process. */
let fontBytes: Promise<[Buffer, Buffer]> | null = null;

/**
 * @returns Regular and bold Geist TTF bytes from assets/fonts.
 */
function loadFonts(): Promise<[Buffer, Buffer]> {
     const dir = path.join(process.cwd(), 'assets', 'fonts');
     fontBytes ??= Promise.all([readFile(path.join(dir, 'Geist-Regular.ttf')), readFile(path.join(dir, 'Geist-Bold.ttf'))]);
     return fontBytes;
}

/** Text options. */
interface TextOptions {
     size?: number;
     bold?: boolean;
     color?: RGB;
     /** Right-align inside a box of this width starting at x. */
     alignRightWidth?: number;
}

/**
 * Cursor-based page writer: keeps the current page and vertical position and
 * starts a new page when content does not fit.
 */
class PdfWriter {
     page: PDFPage;
     y: number;

     constructor(
          private readonly doc: PDFDocument,
          private readonly regular: PDFFont,
          private readonly bold: PDFFont,
     ) {
          this.page = doc.addPage(PAGE);
          this.y = PAGE[1] - MARGIN;
     }

     /**
      * @param height - Space needed below the cursor.
      */
     ensure(height: number): void {
          if (this.y - height < MARGIN) this.newPage();
     }

     /** Starts a new page with the cursor at its top margin. */
     newPage(): void {
          this.page = this.doc.addPage(PAGE);
          this.y = PAGE[1] - MARGIN;
     }

     /**
      * @param bold - Whether the bold face is meant.
      * @returns The font.
      */
     font(bold = false): PDFFont {
          return bold ? this.bold : this.regular;
     }

     /**
      * @param value - Text.
      * @param size - Font size.
      * @param bold - Bold face.
      * @returns Width in points.
      */
     width(value: string, size: number, bold = false): number {
          return this.font(bold).widthOfTextAtSize(value, size);
     }

     /**
      * Draws one line of text with its baseline at y.
      *
      * @param value - Text.
      * @param x - Left edge.
      * @param y - Baseline.
      * @param options - Size, face, colour, alignment.
      */
     text(value: string, x: number, y: number, options: TextOptions = {}): void {
          const size = options.size ?? 9;
          const font = this.font(options.bold);
          const left = options.alignRightWidth !== undefined ? x + options.alignRightWidth - font.widthOfTextAtSize(value, size) : x;
          this.page.drawText(value, { x: left, y, size, font, color: options.color ?? INK });
     }

     /**
      * Breaks text into lines that fit a width, splitting long words as a last resort.
      *
      * @param value - Text.
      * @param width - Available width.
      * @param size - Font size.
      * @param bold - Bold face.
      * @returns Lines.
      */
     wrap(value: string, width: number, size: number, bold = false): string[] {
          const lines: string[] = [];
          for (const paragraph of value.split(/\r?\n/)) {
               let line = '';
               for (const word of paragraph.split(/\s+/).filter(Boolean)) {
                    const candidate = line ? `${line} ${word}` : word;
                    if (this.width(candidate, size, bold) <= width) {
                         line = candidate;
                         continue;
                    }
                    if (line) lines.push(line);
                    let rest = word;
                    while (this.width(rest, size, bold) > width) {
                         let cut = rest.length - 1;
                         while (cut > 1 && this.width(rest.slice(0, cut), size, bold) > width) cut -= 1;
                         lines.push(rest.slice(0, cut));
                         rest = rest.slice(cut);
                    }
                    line = rest;
               }
               lines.push(line);
          }
          return lines;
     }

     /**
      * @param y - Height of the rule.
      * @param thickness - Line width.
      * @param color - Line colour.
      */
     rule(y: number, thickness = 0.6, color: RGB = RULE): void {
          this.page.drawLine({ start: { x: MARGIN, y }, end: { x: MARGIN + WIDTH, y }, thickness, color });
     }
}

/**
 * @param value - Decimal text, e.g. "10.0000".
 * @returns Quantity without trailing zeros and with a decimal comma, e.g. "10" or "2,5".
 */
export function formatQuantity(value: string): string {
     const [whole, fraction = ''] = value.split('.');
     const trimmed = fraction.replace(/0+$/, '');
     return trimmed ? `${whole},${trimmed}` : whole;
}

/**
 * @param day - "YYYY-MM-DD".
 * @returns "DD.MM.YYYY".
 */
export function formatDatePl(day: string): string {
     const [y, m, d] = day.split('-');
     return `${d}.${m}.${y}`;
}

/**
 * @param party - Seller or buyer.
 * @returns Printed lines under the party's name.
 */
function partyLines(party: PdfParty): string[] {
     const lines: string[] = [];
     if (party.nip) lines.push(`NIP ${party.nip}`);
     if (party.addressLine1) lines.push(party.addressLine1);
     if (party.addressLine2) lines.push(party.addressLine2);
     if (party.country && party.country !== 'PL') lines.push(party.country);
     if (party.email) lines.push(party.email);
     if (party.phone) lines.push(party.phone);
     return lines;
}

/**
 * Draws the seller and buyer side by side.
 *
 * @param w - Writer.
 * @param data - Invoice.
 */
function drawParties(w: PdfWriter, data: InvoicePdfData): void {
     const colWidth = WIDTH / 2 - 10;
     const columns: Array<[string, PdfParty]> = [
          ['Sprzedawca', data.seller],
          ['Nabywca', data.buyer],
     ];
     const blocks = columns.map(([title, party]) => ({ title, name: w.wrap(party.name, colWidth, 10.5, true), rest: partyLines(party).flatMap((l) => w.wrap(l, colWidth, 9)) }));
     const height = Math.max(...blocks.map((b) => 16 + b.name.length * 13 + b.rest.length * 12));
     w.ensure(height);
     blocks.forEach((b, i) => {
          const x = MARGIN + i * (WIDTH / 2 + 10);
          let y = w.y;
          w.text(b.title, x, y, { size: 8, color: MUTED });
          y -= 15;
          for (const line of b.name) {
               w.text(line, x, y, { size: 10.5, bold: true });
               y -= 13;
          }
          for (const line of b.rest) {
               w.text(line, x, y, { size: 9 });
               y -= 12;
          }
     });
     w.y -= height + 8;
}

/**
 * Draws a table of lines with a heading.
 *
 * @param w - Writer.
 * @param title - Heading above the table, or null.
 * @param lines - Rows.
 */
function drawLines(w: PdfWriter, title: string | null, lines: PdfLine[]): void {
     const drawHeader = () => {
          w.ensure(title ? 40 : 26);
          if (title) {
               w.text(title, MARGIN, w.y, { size: 10, bold: true });
               w.y -= 14;
          }
          let x = MARGIN;
          for (const col of COLUMNS) {
               w.text(col.title, x + (col.right ? 0 : 2), w.y, { size: 7.5, color: MUTED, alignRightWidth: col.right ? col.width - 2 : undefined });
               x += col.width;
          }
          w.y -= 6;
          w.rule(w.y, 0.8, INK);
          w.y -= 12;
     };
     drawHeader();
     lines.forEach((line, i) => {
          const name = w.wrap(line.name, COLUMNS[1].width - 6, 8.5);
          const height = name.length * 11 + 6;
          if (w.y - height < MARGIN) {
               // Continue on a new page with the column header repeated
               w.newPage();
               drawHeader();
          }
          const cells = [String(i + 1), '', formatQuantity(line.quantity), line.unit, formatAmountPl(line.unitNet), VAT_RATE_SHORT[line.vatRate], formatAmountPl(line.net), formatAmountPl(line.gross)];
          let x = MARGIN;
          COLUMNS.forEach((col, c) => {
               if (c === 1) name.forEach((n, k) => w.text(n, x + 2, w.y - k * 11, { size: 8.5 }));
               else w.text(cells[c], x + (col.right ? 0 : 2), w.y, { size: 8.5, alignRightWidth: col.right ? col.width - 2 : undefined });
               x += col.width;
          });
          const ruleY = w.y - (name.length - 1) * 11 - 5;
          w.rule(ruleY);
          w.y = ruleY - 11;
     });
     w.y -= 4;
}

/**
 * Draws label/value rows aligned to the right edge.
 *
 * @param w - Writer.
 * @param rows - Label, value and whether bold.
 */
function drawSummary(w: PdfWriter, rows: Array<[string, string, boolean?]>): void {
     w.ensure(rows.length * 14 + 6);
     const labelX = MARGIN + WIDTH - 230;
     for (const [label, value, bold] of rows) {
          w.text(label, labelX, w.y, { size: bold ? 10.5 : 9, bold, color: bold ? INK : MUTED });
          w.text(value, labelX, w.y, { size: bold ? 10.5 : 9, bold, alignRightWidth: 230 });
          w.y -= bold ? 16 : 13;
     }
     w.y -= 6;
}

/**
 * @param w - Writer.
 * @param lines - Text lines with optional bold flag.
 */
function drawParagraph(w: PdfWriter, lines: Array<[string, boolean?]>): void {
     for (const [value, bold] of lines) {
          for (const line of w.wrap(value, WIDTH, 9, bold)) {
               w.ensure(12);
               w.text(line, MARGIN, w.y, { size: 9, bold });
               w.y -= 12;
          }
     }
     w.y -= 6;
}

/**
 * Draws the KOD I QR code with its label, or a note that it comes after sending.
 *
 * @param doc - Document.
 * @param w - Writer.
 * @param data - Invoice.
 */
async function drawQr(doc: PDFDocument, w: PdfWriter, data: InvoicePdfData): Promise<void> {
     w.ensure(QR_SIZE + 40);
     w.y -= 4;
     w.rule(w.y);
     w.y -= 14;
     if (!data.ksefUrl) {
          w.text('Kod weryfikacyjny KSeF pojawi się po przesłaniu faktury do KSeF.', MARGIN, w.y, { size: 8.5, color: MUTED });
          w.y -= 12;
          return;
     }
     const png = await QRCode.toBuffer(data.ksefUrl, { type: 'png', errorCorrectionLevel: 'M', margin: 0, scale: 8 });
     const image = await doc.embedPng(png);
     const top = w.y + 6;
     w.page.drawImage(image, { x: MARGIN, y: top - QR_SIZE, width: QR_SIZE, height: QR_SIZE });
     const label = data.ksefNumber ?? KSEF_QR_OFFLINE_LABEL;
     // The KSeF number is ~35 characters: shrink it to the width of the code
     const size = Math.min(8, QR_SIZE / w.width(label, 1, true));
     w.text(label, MARGIN + (QR_SIZE - w.width(label, size, true)) / 2, top - QR_SIZE - 10, { size, bold: true });
     const textX = MARGIN + QR_SIZE + 16;
     w.text('Weryfikacja w KSeF', textX, top - 10, { size: 9, bold: true });
     const info = data.ksefNumber ? `Numer KSeF: ${data.ksefNumber}` : 'Faktura czeka na numer KSeF.';
     w.text(info, textX, top - 24, { size: 8.5, color: MUTED });
     w.wrap(data.ksefUrl, WIDTH - QR_SIZE - 16, 7).forEach((line, i) => w.text(line, textX, top - 38 - i * 9, { size: 7, color: MUTED }));
     w.y = top - QR_SIZE - 22;
}

/**
 * Renders the invoice.
 *
 * @param data - Invoice to print.
 * @returns PDF bytes.
 */
export async function renderInvoicePdf(data: InvoicePdfData): Promise<Uint8Array> {
     const doc = await PDFDocument.create();
     doc.registerFontkit(fontkit);
     const [regularBytes, boldBytes] = await loadFonts();
     const regular = await doc.embedFont(regularBytes, { subset: true });
     const bold = await doc.embedFont(boldBytes, { subset: true });
     doc.setTitle(`${KIND_TITLES[data.kind]} ${data.number}`);
     doc.setAuthor(data.seller.name);
     doc.setCreator('Nokan');
     doc.setLanguage('pl-PL');

     const w = new PdfWriter(doc, regular, bold);

     // Title and dates
     w.text(KIND_TITLES[data.kind], MARGIN, w.y, { size: 10, color: MUTED });
     const dates: Array<[string, string]> = [['Data wystawienia', formatDatePl(data.issueDate)]];
     if (data.saleDate) dates.push([data.kind === 'ZAL' ? 'Data otrzymania zapłaty' : 'Data sprzedaży', formatDatePl(data.saleDate)]);
     if (data.dueDate && !data.paid) dates.push(['Termin płatności', formatDatePl(data.dueDate)]);
     dates.forEach(([label, value], i) => {
          const y = w.y - i * 13;
          w.text(label, MARGIN + WIDTH - 200, y, { size: 8.5, color: MUTED });
          w.text(value, MARGIN + WIDTH - 200, y, { size: 9, alignRightWidth: 200 });
     });
     w.y -= 22;
     w.text(data.number, MARGIN, w.y, { size: 20, bold: true });
     w.y = Math.min(w.y, PAGE[1] - MARGIN - dates.length * 13) - 14;
     w.rule(w.y, 1.6, INK);
     w.y -= 18;

     drawParties(w, data);

     if (data.kind === 'KOR' && data.corrected) {
          const ref = `Korekta faktury ${data.corrected.number} z dnia ${formatDatePl(data.corrected.issueDate)}${data.corrected.ksefNumber ? `, numer KSeF ${data.corrected.ksefNumber}` : ''}`;
          drawParagraph(w, [[ref, true], ...(data.correctionReason ? ([[`Przyczyna korekty: ${data.correctionReason}`]] as Array<[string]>) : [])]);
          drawLines(w, 'Przed korektą', data.linesBefore);
          drawLines(w, 'Po korekcie', data.lines);
     } else {
          drawLines(w, data.kind === 'ZAL' ? 'Zamówienie' : null, data.lines);
     }

     if (data.kind === 'ROZ' && data.advances.length) {
          drawParagraph(w, [
               ['Rozliczone zaliczki', true],
               ...data.advances.map((a): [string] => [`${a.number} z dnia ${formatDatePl(a.issueDate)}${a.gross ? `: ${formatAmountPl(a.gross)} ${data.currency}` : ''}${a.ksefNumber ? `, KSeF ${a.ksefNumber}` : ''}`]),
          ]);
     }

     const cur = data.currency;
     const totalsLabel = data.kind === 'KOR' ? 'Różnica' : data.kind === 'ZAL' ? 'Otrzymana zaliczka' : 'Razem';
     const payLabel = Number(data.totals.gross) < 0 ? 'Do zwrotu' : data.paid ? 'Zapłacono' : 'Do zapłaty';
     drawSummary(w, [
          [`${totalsLabel} netto`, `${formatAmountPl(data.totals.net)} ${cur}`],
          [`${totalsLabel} VAT`, `${formatAmountPl(data.totals.vat)} ${cur}`],
          [payLabel, `${formatAmountPl(Math.abs(Number(data.totals.gross)).toFixed(2))} ${cur}`, true],
     ]);

     const payment: Array<[string, boolean?]> = [[`Sposób płatności: ${PAYMENT_LABELS[data.paymentMethod]}`]];
     if (data.paymentMethod === 'transfer' && data.seller.bankAccount) payment.push([`Rachunek: ${data.seller.bankAccount}${data.seller.bankName ? ` (${data.seller.bankName})` : ''}`]);
     if (data.notes) payment.push([data.notes]);
     drawParagraph(w, payment);

     await drawQr(doc, w, data);
     return doc.save();
}
