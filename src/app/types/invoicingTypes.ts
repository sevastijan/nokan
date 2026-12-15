/**
 * Invoicing module types shared by the server procedures and the client (NG-50).
 *
 * @module app/types/invoicingTypes
 */

/** KSeF environment of the seller. */
export type KsefEnv = 'test' | 'demo' | 'prod';

/** Invoice kind: VAT, advance (ZAL), settlement (ROZ), correction (KOR). */
export type InvoiceKind = 'VAT' | 'ZAL' | 'ROZ' | 'KOR';

/** When a numbering series starts again from 1. */
export type InvoiceResetPeriod = 'year' | 'month' | 'never';

/** The issuing company. The KSeF token itself never leaves the server. */
export interface InvoiceSeller {
     id: string;
     name: string;
     nip: string;
     address_line1: string;
     address_line2: string | null;
     country_code: string;
     email: string | null;
     phone: string | null;
     bank_account: string | null;
     bank_name: string | null;
     default_payment_days: number;
     ksef_env: KsefEnv;
     /** Whether a KSeF token is stored. */
     ksef_token_set: boolean;
     ksef_token_set_at: string | null;
     updated_at: string;
}

/** Seller fields the form sends. */
export type InvoiceSellerInput = Pick<InvoiceSeller, 'name' | 'nip' | 'address_line1' | 'address_line2' | 'country_code' | 'email' | 'phone' | 'bank_account' | 'bank_name' | 'default_payment_days' | 'ksef_env'>;

/** Numbering series. */
export interface InvoiceSeries {
     id: string;
     name: string;
     kind: InvoiceKind;
     pattern: string;
     reset_period: InvoiceResetPeriod;
     current_period: string | null;
     next_number: number;
     is_default: boolean;
     /** Invoices that use the series; pattern and reset are locked once it is above 0. */
     invoice_count: number;
     /** The number the next invoice issued today would get. */
     next_preview: string;
}

/** Series fields the form sends. */
export type InvoiceSeriesInput = Pick<InvoiceSeries, 'name' | 'kind' | 'pattern' | 'reset_period' | 'is_default'>;
