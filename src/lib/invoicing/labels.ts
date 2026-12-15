/**
 * Invoice labels and money formatting shared by the screens and the PDF.
 *
 * @module lib/invoicing/labels
 */

import type { InvoiceKind, InvoicePaymentMethod, InvoiceVatRate } from '@/app/types/invoicingTypes';

/** Document titles of invoice kinds, as printed on the invoice. */
export const KIND_TITLES: Record<InvoiceKind, string> = {
     VAT: 'Faktura VAT',
     ZAL: 'Faktura zaliczkowa',
     ROZ: 'Faktura rozliczeniowa',
     KOR: 'Faktura korygująca',
};

/** VAT rates with readable names, in the order the form lists them. */
export const VAT_RATE_LABELS: Record<InvoiceVatRate, string> = {
     '23': '23%',
     '8': '8%',
     '5': '5%',
     '0 KR': '0% (kraj)',
     '0 WDT': '0% (WDT)',
     '0 EX': '0% (eksport)',
     zw: 'zw',
     'np II': 'np. (usługi UE, odwrotne obciążenie)',
     'np I': 'np. (poza krajem)',
     oo: 'oo (odwrotne obciążenie krajowe)',
};

/** Short VAT rate names for narrow table cells. */
export const VAT_RATE_SHORT: Record<InvoiceVatRate, string> = {
     '23': '23%',
     '8': '8%',
     '5': '5%',
     '0 KR': '0%',
     '0 WDT': '0% WDT',
     '0 EX': '0% EX',
     zw: 'zw',
     'np II': 'np',
     'np I': 'np',
     oo: 'oo',
};

/** Polish names of payment methods. */
export const PAYMENT_LABELS: Record<InvoicePaymentMethod, string> = {
     transfer: 'Przelew',
     cash: 'Gotówka',
     card: 'Karta',
     other: 'Inna',
};

/**
 * @param amount - Decimal text.
 * @returns Number formatted for Poland without currency, e.g. "1845,00".
 */
export function formatAmountPl(amount: string): string {
     return new Intl.NumberFormat('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(amount));
}

/**
 * @param amount - Decimal text.
 * @param currency - ISO code.
 * @returns Amount formatted for Poland, e.g. "1845,00 PLN".
 */
export function formatMoney(amount: string, currency = 'PLN'): string {
     return `${formatAmountPl(amount)} ${currency}`;
}
