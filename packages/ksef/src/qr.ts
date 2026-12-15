/**
 * KSeF verification links ("KOD I") printed as a QR code on an invoice's
 * visualisation, per the official KSeF 2.0 docs (kody-qr.md).
 *
 * @module ksef/qr
 */

import { createHash } from 'node:crypto';
import type { KsefEnvironment } from './environments';

/** Base URL of the QR verification service of each environment. */
export const KSEF_QR_URLS: Readonly<Record<KsefEnvironment, string>> = {
     test: 'https://qr-test.ksef.mf.gov.pl',
     demo: 'https://qr-demo.ksef.mf.gov.pl',
     prod: 'https://qr.ksef.mf.gov.pl',
};

/** Label printed under the QR code while the invoice has no KSeF number yet. */
export const KSEF_QR_OFFLINE_LABEL = 'OFFLINE';

/** Input of {@link invoiceVerificationUrl}. */
export interface InvoiceVerificationInput {
     environment: KsefEnvironment;
     /** Seller NIP, digits only. */
     sellerNip: string;
     /** Issue date (P_1) as YYYY-MM-DD. */
     issueDate: string;
     /** The FA(3) XML exactly as sent to KSeF. */
     xml: string | Uint8Array;
}

/**
 * @param xml - Invoice file as sent to KSeF.
 * @returns SHA-256 of the file in Base64URL without padding.
 */
export function invoiceHashBase64Url(xml: string | Uint8Array): string {
     return createHash('sha256').update(xml).digest('base64url');
}

/**
 * Builds the KOD I link: `<qr host>/invoice/<NIP>/<DD-MM-YYYY>/<sha256 base64url>`.
 *
 * @param input - Environment, seller NIP, issue date and the XML.
 * @returns Verification URL to encode in the QR code.
 * @throws Error when the NIP or date is malformed.
 */
export function invoiceVerificationUrl(input: InvoiceVerificationInput): string {
     if (!/^\d{10}$/.test(input.sellerNip)) throw new Error('Seller NIP must have 10 digits');
     const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.issueDate);
     if (!match) throw new Error('Issue date must be YYYY-MM-DD');
     const [, year, month, day] = match;
     return `${KSEF_QR_URLS[input.environment]}/invoice/${input.sellerNip}/${day}-${month}-${year}/${invoiceHashBase64Url(input.xml)}`;
}
