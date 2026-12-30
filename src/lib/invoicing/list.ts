/**
 * Order and grouping of the invoice list, and labels of one invoice.
 *
 * @module lib/invoicing/list
 */
import type { InvoiceSummary } from '@/app/types/invoicingTypes';
import { calendarDaysBetween } from '@/lib/format-date';
import { plural } from '@/lib/plural';
import { formatMoney } from './labels';

/** Groups of the list, from what needs action to what is closed. */
export type InvoiceGroupId = 'problem' | 'overdue' | 'waiting' | 'draft' | 'paid' | 'cancelled';

const GROUPS: ReadonlyArray<{ id: InvoiceGroupId; title: string }> = [
     { id: 'problem', title: 'Problem z KSeF' },
     { id: 'overdue', title: 'Po terminie' },
     { id: 'waiting', title: 'Czekają na zapłatę' },
     { id: 'draft', title: 'Szkice' },
     { id: 'paid', title: 'Opłacone' },
     { id: 'cancelled', title: 'Anulowane' },
];

/** Fields the grouping needs. */
type Listed = Pick<InvoiceSummary, 'status' | 'ksef_status' | 'due_date' | 'paid_at'>;

/**
 * Money as people write it: zł for PLN, the currency code otherwise.
 *
 * @param amount - Decimal string.
 * @param currency - ISO code.
 * @returns For example "12 300,00 zł".
 */
export function displayMoney(amount: string, currency = 'PLN'): string {
     return formatMoney(amount, currency).replace(/ PLN$/, ' zł');
}

/**
 * @param invoice - Invoice.
 * @param now - Current time.
 * @returns Days after the deadline; 0 when not late or without a deadline.
 */
export function daysOverdue(invoice: Pick<InvoiceSummary, 'due_date'>, now = new Date()): number {
     return invoice.due_date ? Math.max(0, calendarDaysBetween(new Date(`${invoice.due_date}T00:00`), now)) : 0;
}

/**
 * @param invoice - Invoice.
 * @param now - Current time.
 * @returns Its group; a failed KSeF delivery comes before payment, because it must be fixed first.
 */
export function invoiceGroup(invoice: Listed, now = new Date()): InvoiceGroupId {
     if (invoice.status === 'draft' || invoice.status === 'cancelled') return invoice.status;
     if (invoice.ksef_status === 'error' || invoice.ksef_status === 'rejected') return 'problem';
     if (invoice.status === 'paid') return 'paid';
     return daysOverdue(invoice, now) > 0 ? 'overdue' : 'waiting';
}

/**
 * Groups invoices; unpaid ones by deadline, the others from the newest. Empty groups are left out.
 *
 * @param invoices - Invoices.
 * @param now - Current time.
 * @returns Groups in display order.
 */
export function groupInvoices<T extends InvoiceSummary>(invoices: T[], now = new Date()): Array<{ id: InvoiceGroupId; title: string; invoices: T[] }> {
     const byDue = (a: T, b: T) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999');
     const byNewest = (a: T, b: T) => (b.paid_at ?? b.issue_date ?? b.created_at).localeCompare(a.paid_at ?? a.issue_date ?? a.created_at);
     return GROUPS.map((group) => ({ ...group, invoices: invoices.filter((i) => invoiceGroup(i, now) === group.id).sort(group.id === 'overdue' || group.id === 'waiting' ? byDue : byNewest) })).filter((group) => group.invoices.length > 0);
}

/**
 * @param invoices - Invoices.
 * @returns What clients still have to pay, per currency, e.g. "18 450,00 zł"; empty when nothing.
 */
export function amountDue(invoices: Array<Pick<InvoiceSummary, 'status' | 'gross_total' | 'currency'>>): string {
     const sums = new Map<string, number>();
     invoices.filter((i) => i.status === 'issued').forEach((i) => sums.set(i.currency, (sums.get(i.currency) ?? 0) + Math.round(Number(i.gross_total) * 100)));
     return [...sums].map(([currency, cents]) => displayMoney((cents / 100).toFixed(2), currency)).join(' i ');
}

/**
 * State of an invoice in words.
 *
 * @param invoice - Invoice.
 * @param now - Current time.
 * @returns For example "6 dni po terminie" and whether it needs a warning colour.
 */
export function invoiceState(invoice: Listed, now = new Date()): { label: string; late: boolean } {
     const day = (value: string) => new Date(value.length > 10 ? value : `${value}T00:00`).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' });
     if (invoice.status === 'draft') return { label: 'Szkic', late: false };
     if (invoice.status === 'cancelled') return { label: 'Anulowana', late: false };
     if (invoice.status === 'paid') return { label: invoice.paid_at ? `Opłacona ${day(invoice.paid_at)}` : 'Opłacona', late: false };
     const late = daysOverdue(invoice, now);
     if (late > 0) return { label: `${late} ${plural(late, 'dzień', 'dni', 'dni')} po terminie`, late: true };
     return { label: invoice.due_date ? `Czeka na zapłatę do ${day(invoice.due_date)}` : 'Czeka na zapłatę', late: false };
}
