/**
 * Input of the FA(3) builder: what an invoice says, in plain terms. The builder
 * maps it to FA(3) element names.
 *
 * @module ksef/fa3/types
 */

/** VAT rate codes of FA(3) (P_12). */
export type Fa3VatRate = '23' | '8' | '5' | '0 KR' | '0 WDT' | '0 EX' | 'zw' | 'oo' | 'np I' | 'np II';

/** Amount as a decimal string ("123.45") or number. */
export type Amount = string | number;

/** Postal address in two lines. */
export interface Fa3Address {
     /** ISO 3166-1 alpha-2, e.g. "PL". */
     countryCode: string;
     /** Street and number. */
     line1: string;
     /** Postcode and city. */
     line2?: string | null;
}

/** The seller (Podmiot1). */
export interface Fa3Seller {
     nip: string;
     name: string;
     address: Fa3Address;
     email?: string | null;
     phone?: string | null;
}

/** How the buyer is identified (Podmiot2/DaneIdentyfikacyjne). */
export type Fa3BuyerId =
     | { type: 'nip'; nip: string }
     | { type: 'eu-vat'; countryCode: string; vatNumber: string }
     | { type: 'foreign'; countryCode?: string | null; id: string }
     | { type: 'none' };

/** The buyer (Podmiot2). */
export interface Fa3Buyer {
     id: Fa3BuyerId;
     name: string;
     address?: Fa3Address | null;
     email?: string | null;
     phone?: string | null;
     customerNumber?: string | null;
}

/** One invoice line (FaWiersz). */
export interface Fa3Line {
     name: string;
     /** Unit of measure, e.g. "szt.", "h". */
     unit?: string | null;
     quantity: Amount;
     /** Net unit price (P_9A). */
     unitNet: Amount;
     /** Net value of the line (P_11); computed from quantity x unitNet when omitted. */
     net?: Amount;
     vatRate: Fa3VatRate;
     pkwiu?: string | null;
     /** GTU_01..GTU_13. */
     gtu?: string | null;
}

/** Legal basis of a VAT exemption, required when any line is "zw". */
export interface Fa3Exemption {
     /** law: Polish VAT act (P_19A), directive: EU directive (P_19B), other: other basis (P_19C). */
     basis: 'law' | 'directive' | 'other';
     /** e.g. "art. 43 ust. 1 pkt 19 ustawy o VAT". */
     text: string;
}

/** Invoice annotations (Adnotacje). All default to "no". */
export interface Fa3Annotations {
     cashMethod?: boolean;
     selfBilling?: boolean;
     reverseCharge?: boolean;
     splitPayment?: boolean;
     exemption?: Fa3Exemption | null;
}

/** Payment method codes of FA(3). */
export type Fa3PaymentMethod = 'cash' | 'card' | 'voucher' | 'cheque' | 'credit' | 'transfer' | 'mobile';

/** Payment (Platnosc). */
export interface Fa3Payment {
     /** "YYYY-MM-DD". */
     dueDate?: string | null;
     method?: Fa3PaymentMethod | null;
     bankAccount?: string | null;
     bankName?: string | null;
     /** Set when the invoice is already paid. */
     paidOn?: string | null;
}

/** A VAT invoice for FA(3). */
export interface Fa3Invoice {
     /** Only "VAT" in this version; advance, settlement and correction come next. */
     kind: 'VAT';
     number: string;
     /** "YYYY-MM-DD" (P_1). */
     issueDate: string;
     /** "YYYY-MM-DD" (P_6), when different from the issue date. */
     saleDate?: string | null;
     placeOfIssue?: string | null;
     /** ISO 4217, default PLN. */
     currency?: string;
     /** NBP rate for a foreign currency; VAT is then also stated in PLN (P_14_xW). */
     exchangeRate?: Amount | null;
     seller: Fa3Seller;
     buyer: Fa3Buyer;
     lines: Fa3Line[];
     annotations?: Fa3Annotations;
     payment?: Fa3Payment | null;
     /** Free key/value notes (DodatkowyOpis). */
     notes?: Array<{ key: string; value: string }>;
     /** DataWytworzeniaFa; defaults to now. */
     createdAt?: Date;
     /** SystemInfo; defaults to "Nokan". */
     systemInfo?: string;
}
