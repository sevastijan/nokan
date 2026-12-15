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

/** VAT rate codes of FA(3), as stored on invoice lines. */
export type InvoiceVatRate = '23' | '8' | '5' | '0 KR' | '0 WDT' | '0 EX' | 'zw' | 'np I' | 'np II' | 'oo';

/** Lifecycle of an invoice. */
export type InvoiceStatus = 'draft' | 'issued' | 'paid' | 'cancelled';

/** Where the invoice is on its way to KSeF. */
export type InvoiceKsefStatus = 'none' | 'pending' | 'sent' | 'accepted' | 'rejected' | 'error';

/** Payment method. */
export type InvoicePaymentMethod = 'transfer' | 'cash' | 'card' | 'other';

/** One line as the form sends it. Amounts are decimal strings. */
export interface InvoiceLineInput {
     name: string;
     quantity: string;
     unit: string;
     unit_net: string;
     vat_rate: InvoiceVatRate;
     pkwiu?: string | null;
     gtu?: string | null;
}

/** A stored line with computed values. */
export interface InvoiceLine extends InvoiceLineInput {
     id: string;
     position: number;
     net: string;
     vat: string;
     gross: string;
}

/** Fields of a draft the form sends. */
export interface InvoiceDraftInput {
     kind: InvoiceKind;
     series_id?: string | null;
     issue_date?: string | null;
     sale_date?: string | null;
     due_date?: string | null;
     payment_method?: InvoicePaymentMethod;
     currency?: string;
     exchange_rate?: string | null;
     crm_company_id?: string | null;
     deal_id?: string | null;
     buyer_name?: string;
     buyer_nip?: string | null;
     buyer_address_line1?: string | null;
     buyer_address_line2?: string | null;
     buyer_country?: string;
     buyer_email?: string | null;
     buyer_is_company?: boolean;
     notes?: string | null;
     /** KOR: the issued invoice being corrected. */
     corrects_id?: string | null;
     correction_reason?: string | null;
     /** ZAL: gross amount of the advance received. */
     advance_gross?: string | null;
     /** ROZ: issued advance invoices settled by this one. */
     advance_ids?: string[];
     lines: InvoiceLineInput[];
}

/** A short reference to another invoice. */
export interface InvoiceRef {
     id: string;
     number: string | null;
     kind: InvoiceKind;
     issue_date: string | null;
     gross_total: string;
     ksef_number: string | null;
}

/** Invoice on the list. */
export interface InvoiceSummary {
     id: string;
     kind: InvoiceKind;
     number: string | null;
     status: InvoiceStatus;
     issue_date: string | null;
     due_date: string | null;
     buyer_name: string;
     buyer_nip: string | null;
     currency: string;
     net_total: string;
     vat_total: string;
     gross_total: string;
     ksef_status: InvoiceKsefStatus;
     ksef_number: string | null;
     ksef_error: string | null;
     paid_at: string | null;
     created_at: string;
}

/** Invoice with everything the detail view shows. */
export interface InvoiceDetail extends InvoiceSummary {
     series_id: string | null;
     sale_date: string | null;
     payment_method: InvoicePaymentMethod;
     exchange_rate: string | null;
     crm_company_id: string | null;
     deal_id: string | null;
     buyer_address_line1: string | null;
     buyer_address_line2: string | null;
     buyer_country: string;
     buyer_email: string | null;
     buyer_is_company: boolean;
     notes: string | null;
     correction_reason: string | null;
     corrects: InvoiceRef | null;
     advances: InvoiceRef[];
     lines: InvoiceLine[];
     ksef_sent_at: string | null;
     ksef_accepted_at: string | null;
     has_upo: boolean;
     /** When the PDF was e-mailed, and to whom. */
     mailed_at: string | null;
     mailed_to: string | null;
     /** Last e-mail failure. */
     mail_error: string | null;
}
