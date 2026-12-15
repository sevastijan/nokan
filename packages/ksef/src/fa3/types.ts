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

/** Fields every FA(3) invoice has, whatever its kind. */
export interface Fa3InvoiceBase {
     number: string;
     /** "YYYY-MM-DD" (P_1). */
     issueDate: string;
     /**
      * "YYYY-MM-DD" (P_6), when different from the issue date: date of sale, or
      * for an advance invoice the date the advance was received.
      */
     saleDate?: string | null;
     placeOfIssue?: string | null;
     /** ISO 4217, default PLN. */
     currency?: string;
     /** NBP rate for a foreign currency; VAT is then also stated in PLN (P_14_xW). */
     exchangeRate?: Amount | null;
     seller: Fa3Seller;
     buyer: Fa3Buyer;
     annotations?: Fa3Annotations;
     payment?: Fa3Payment | null;
     /** Free key/value notes (DodatkowyOpis). */
     notes?: Array<{ key: string; value: string }>;
     /** DataWytworzeniaFa; defaults to now. */
     createdAt?: Date;
     /** SystemInfo; defaults to "Nokan". */
     systemInfo?: string;
}

/** A plain VAT invoice (RodzajFaktury VAT). */
export interface Fa3VatInvoice extends Fa3InvoiceBase {
     kind: 'VAT';
     lines: Fa3Line[];
}

/**
 * An advance invoice (ZAL, art. 106f): documents a payment received before the
 * sale. The ordered goods go to Zamowienie; the advance is split over their VAT
 * rates in proportion to the gross order value and its VAT is computed from the
 * gross amount (art. 106f ust. 1 pkt 3).
 */
export interface Fa3AdvanceInvoice extends Fa3InvoiceBase {
     kind: 'ZAL';
     /** What was ordered: lines of the order or contract (ZamowienieWiersz). */
     orderLines: Fa3Line[];
     /** Gross amount received (P_15). */
     advanceGross: Amount;
}

/** Totals of one VAT rate as given by the caller, e.g. stored with an advance invoice. */
export interface Fa3RateAmount {
     rate: Fa3VatRate;
     net: Amount;
     vat: Amount;
}

/** An advance invoice settled by a settlement invoice. */
export interface Fa3AdvanceRef {
     /** Invoice number of the advance invoice. */
     number: string;
     /** Its KSeF number; omit when it was issued outside KSeF. */
     ksefNumber?: string | null;
     /** Net and VAT per rate the advance invoice stated. */
     byRate: Fa3RateAmount[];
}

/**
 * A settlement invoice (ROZ, art. 106f ust. 3): states the whole sale in its
 * lines, while the totals show what remains after the advances.
 */
export interface Fa3SettlementInvoice extends Fa3InvoiceBase {
     kind: 'ROZ';
     lines: Fa3Line[];
     advances: Fa3AdvanceRef[];
}

/** The invoice a correction corrects (DaneFaKorygowanej). */
export interface Fa3CorrectedInvoice {
     number: string;
     /** "YYYY-MM-DD". */
     issueDate: string;
     /** KSeF number; omit when the corrected invoice was issued outside KSeF. */
     ksefNumber?: string | null;
}

/**
 * When the correction counts for VAT (TypKorekty): in the period of the
 * original invoice, of the correction, or another date.
 */
export type Fa3CorrectionEffect = 'original' | 'correction' | 'other';

/**
 * A correcting invoice (KOR, art. 106j) in the before/after style: the lines
 * before the correction are written with StanPrzed, followed by the lines
 * after it; the totals are the differences.
 */
export interface Fa3CorrectionInvoice extends Fa3InvoiceBase {
     kind: 'KOR';
     corrected: Fa3CorrectedInvoice;
     /** PrzyczynaKorekty. */
     reason?: string | null;
     effect?: Fa3CorrectionEffect | null;
     /** Lines as they were on the corrected invoice (the ones that change). */
     linesBefore: Fa3Line[];
     /** The same lines after the correction; an empty list cancels them. */
     lines: Fa3Line[];
}

/** Any invoice the FA(3) builder handles. */
export type Fa3Invoice = Fa3VatInvoice | Fa3AdvanceInvoice | Fa3SettlementInvoice | Fa3CorrectionInvoice;

/** The kinds the builder handles (RodzajFaktury). */
export type Fa3InvoiceKind = Fa3Invoice['kind'];
