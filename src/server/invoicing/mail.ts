/**
 * E-mails an issued invoice as PDF to the buyer. Sent automatically once KSeF
 * gives the invoice its number (only when INVOICING_MAIL=on) and on demand
 * from the invoice screen.
 *
 * @module server/invoicing/mail
 */

import type { Db } from '@/server/db/client';
import { formatAmountPl, KIND_TITLES } from '@/lib/invoicing/labels';
import { loadInvoicePdfData, type InvoicePdfData } from './pdf/data';
import { formatDatePl, renderInvoicePdf } from './pdf/render';

/** One invoice e-mail. */
export interface InvoiceMail {
     to: string;
     subject: string;
     text: string;
     html: string;
     replyTo?: string;
     attachments: Array<{ filename: string; content: Buffer }>;
}

/** Sends one e-mail; throws when the provider refuses it. Injectable for tests. */
export type InvoiceMailer = (mail: InvoiceMail) => Promise<void>;

/**
 * Sends through Resend with RESEND_API_KEY, from INVOICING_MAIL_FROM or EMAIL_FROM.
 *
 * @param mail - E-mail.
 * @throws Error when no key or sender is configured, or Resend refuses.
 */
export const resendInvoiceMailer: InvoiceMailer = async (mail) => {
     const from = process.env.INVOICING_MAIL_FROM || process.env.EMAIL_FROM;
     if (!process.env.RESEND_API_KEY || !from) throw new Error('Brak RESEND_API_KEY albo nadawcy (INVOICING_MAIL_FROM / EMAIL_FROM)');
     const { Resend } = await import('resend');
     const resend = new Resend(process.env.RESEND_API_KEY);
     const { error } = await resend.emails.send({ from, to: [mail.to], subject: mail.subject, text: mail.text, html: mail.html, replyTo: mail.replyTo, attachments: mail.attachments });
     if (error) throw new Error(error.message);
};

/**
 * @param value - Text.
 * @returns Text safe inside HTML.
 */
function escapeHtml(value: string): string {
     return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * @param number - Invoice number.
 * @returns File name of the PDF, e.g. "FV_1_12_2026.pdf".
 */
export function pdfFileName(number: string): string {
     return `${number.replace(/[^\w.-]+/g, '_')}.pdf`;
}

/**
 * Builds the subject and body. Pure, so it can be tested without sending.
 *
 * @param data - Printed invoice.
 * @returns Subject, plain text and HTML.
 */
export function composeInvoiceMail(data: InvoicePdfData): Pick<InvoiceMail, 'subject' | 'text' | 'html'> {
     const title = KIND_TITLES[data.kind];
     const amount = `${formatAmountPl(Math.abs(Number(data.totals.gross)).toFixed(2))} ${data.currency}`;
     const lines = [`Dzień dobry,`, ``, `w załączniku przesyłamy: ${title.toLowerCase()} ${data.number} z dnia ${formatDatePl(data.issueDate)}.`];
     if (Number(data.totals.gross) < 0) lines.push(`Kwota do zwrotu: ${amount}.`);
     else if (data.paid || data.kind === 'ZAL') lines.push(`Kwota: ${amount}${data.paid ? ' (opłacona)' : ''}.`);
     else lines.push(`Do zapłaty: ${amount}${data.dueDate ? `, termin ${formatDatePl(data.dueDate)}` : ''}.`);
     if (!data.paid && data.paymentMethod === 'transfer' && data.seller.bankAccount && Number(data.totals.gross) > 0) lines.push(`Rachunek: ${data.seller.bankAccount}, tytuł: ${data.number}.`);
     if (data.ksefNumber) lines.push(`Faktura jest w KSeF pod numerem ${data.ksefNumber}.`);
     lines.push(``, `Pozdrawiamy`, data.seller.name);
     const text = lines.join('\n');
     const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#111">${lines.map((l) => (l ? `<p style="margin:0">${escapeHtml(l)}</p>` : '<br>')).join('')}</div>`;
     return { subject: `${title} ${data.number} - ${data.seller.name}`, text, html };
}

/** Result of {@link sendInvoiceMail}. */
export type SendInvoiceMailResult = { sent: true; to: string } | { sent: false; reason: string };

/**
 * Renders the PDF, sends it to the buyer and records the outcome on the invoice.
 *
 * @param db - Prisma client.
 * @param id - Invoice id.
 * @param mailer - E-mail sender.
 * @param to - Address; defaults to the invoice's buyer e-mail.
 * @returns Whether it was sent, or why not.
 */
export async function sendInvoiceMail(db: Db, id: string, mailer: InvoiceMailer, to?: string): Promise<SendInvoiceMailResult> {
     const data = await loadInvoicePdfData(db, id);
     if (!data) return { sent: false, reason: 'Nie ma takiej faktury' };
     const address = (to ?? data.buyer.email ?? '').trim();
     if (!address) return { sent: false, reason: 'Faktura nie ma adresu e-mail nabywcy' };
     try {
          const pdf = await renderInvoicePdf(data);
          await mailer({ to: address, ...composeInvoiceMail(data), replyTo: data.seller.email ?? undefined, attachments: [{ filename: pdfFileName(data.number), content: Buffer.from(pdf) }] });
     } catch (err) {
          const message = (err instanceof Error ? err.message : String(err)).slice(0, 2000);
          await db.invoices.update({ where: { id }, data: { mail_error: message } });
          await db.ksef_events.create({ data: { invoice_id: id, operation: 'mail', message: `Błąd wysyłki do ${address}: ${message}` } });
          return { sent: false, reason: message };
     }
     await db.invoices.update({ where: { id }, data: { mailed_at: new Date(), mailed_to: address, mail_error: null } });
     await db.ksef_events.create({ data: { invoice_id: id, operation: 'mail', message: `Wysłano do ${address}` } });
     return { sent: true, to: address };
}

/**
 * Mails invoices that KSeF accepted and that were not mailed yet. A failed
 * send is not retried automatically; the invoice screen shows the error.
 *
 * @param db - Prisma client.
 * @param mailer - E-mail sender.
 * @param limit - Most invoices per call.
 * @returns How many were sent.
 */
export async function mailAcceptedInvoices(db: Db, mailer: InvoiceMailer, limit = 10): Promise<number> {
     const due = await db.invoices.findMany({
          where: { ksef_status: 'accepted', status: { in: ['issued', 'paid'] }, source: 'nokan', mailed_at: null, mail_error: null, buyer_email: { not: null } },
          orderBy: { ksef_accepted_at: 'asc' },
          take: limit,
          select: { id: true },
     });
     let sent = 0;
     for (const { id } of due) if ((await sendInvoiceMail(db, id, mailer)).sent) sent += 1;
     return sent;
}
