/**
 * Labels and helpers shared by the invoicing screens.
 *
 * @module app/components/Invoicing/shared
 */

import type { InvoiceKind, InvoiceKsefStatus, InvoicePaymentMethod, InvoiceResetPeriod, InvoiceStatus, InvoiceVatRate, KsefEnv } from '@/app/types/invoicingTypes';

export { errorText, formatDateTime } from '@/app/components/Outreach/shared';

/** Polish names of invoice kinds. */
export const KIND_LABELS: Record<InvoiceKind, string> = {
     VAT: 'Faktura VAT',
     ZAL: 'Zaliczkowa',
     ROZ: 'Rozliczeniowa',
     KOR: 'Korekta',
};

/** Polish names of reset periods. */
export const RESET_LABELS: Record<InvoiceResetPeriod, string> = {
     year: 'co rok',
     month: 'co miesiąc',
     never: 'nigdy',
};

/** KSeF environments with one line of help. */
export const KSEF_ENV_LABELS: Record<KsefEnv, string> = {
     test: 'TEST (dane fikcyjne)',
     demo: 'DEMO (prawdziwe dane, bez skutków prawnych)',
     prod: 'PRODUKCJA',
};

/** Polish names of invoice statuses. */
export const STATUS_LABELS: Record<InvoiceStatus, string> = {
     draft: 'Szkic',
     issued: 'Wystawiona',
     paid: 'Opłacona',
     cancelled: 'Anulowana',
};

/** KSeF states with the badge tone that shows them. */
export const KSEF_STATUS: Record<InvoiceKsefStatus, { label: string; tone: 'neutral' | 'accent' | 'danger' | 'warning' | 'info' }> = {
     none: { label: 'nie wysłana', tone: 'neutral' },
     pending: { label: 'czeka na wysyłkę', tone: 'info' },
     sent: { label: 'w KSeF, czeka na numer', tone: 'info' },
     accepted: { label: 'przyjęta w KSeF', tone: 'accent' },
     rejected: { label: 'odrzucona przez KSeF', tone: 'danger' },
     error: { label: 'błąd wysyłki', tone: 'danger' },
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

/** Polish names of payment methods. */
export const PAYMENT_LABELS: Record<InvoicePaymentMethod, string> = {
     transfer: 'Przelew',
     cash: 'Gotówka',
     card: 'Karta',
     other: 'Inna',
};

/**
 * @param amount - Decimal text.
 * @param currency - ISO code.
 * @returns Amount formatted for Poland, e.g. "1 845,00 PLN".
 */
export function formatMoney(amount: string, currency = 'PLN'): string {
     return `${new Intl.NumberFormat('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(amount))} ${currency}`;
}

/**
 * Saves text as a file in the browser.
 *
 * @param fileName - Name of the download.
 * @param content - File content.
 * @param type - MIME type.
 */
export function downloadText(fileName: string, content: string, type = 'application/xml'): void {
     const url = URL.createObjectURL(new Blob([content], { type }));
     const a = document.createElement('a');
     a.href = url;
     a.download = fileName;
     a.click();
     URL.revokeObjectURL(url);
}
