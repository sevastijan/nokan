/**
 * Labels and helpers shared by the invoicing screens.
 *
 * @module app/components/Invoicing/shared
 */

import type { InvoiceKind, InvoiceResetPeriod, KsefEnv } from '@/app/types/invoicingTypes';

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
