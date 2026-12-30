/**
 * Labels and helpers shared by the invoicing screens.
 *
 * @module app/components/Invoicing/shared
 */

import type { InvoiceKind, InvoiceKsefStatus, InvoiceResetPeriod, InvoiceStatus, KsefEnv } from '@/app/types/invoicingTypes';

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

export { VAT_RATE_LABELS, PAYMENT_LABELS } from '@/lib/invoicing/labels';
export { displayMoney as formatMoney } from '@/lib/invoicing/list';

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

/**
 * Saves Base64 content (e.g. a PDF) as a file in the browser.
 *
 * @param fileName - Name of the download.
 * @param base64 - File content in Base64.
 * @param type - MIME type.
 */
export function downloadBase64(fileName: string, base64: string, type = 'application/pdf'): void {
     const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
     const url = URL.createObjectURL(new Blob([bytes], { type }));
     const a = document.createElement('a');
     a.href = url;
     a.download = fileName;
     a.click();
     URL.revokeObjectURL(url);
}
