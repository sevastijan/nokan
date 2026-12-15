/**
 * Invoicing settings (NG-50, F0): INTR's seller data, the KSeF token
 * (write-only) and numbering series. Every procedure checks invoicing access
 * first, so callers outside INVOICING_ALLOWED_EMAILS get 404.
 *
 * @module server/rpc/procedures/invoicing
 */

import type { Prisma } from '@/generated/prisma/client';
import type { InvoiceKind, InvoiceResetPeriod, InvoiceSeller, InvoiceSellerInput, InvoiceSeries, InvoiceSeriesInput, KsefEnv } from '@/app/types/invoicingTypes';
import { procedure } from '../procedure';
import type { RpcContext } from '../procedure';
import { badRequest, conflict, notFound } from '../errors';
import { assertInvoicingAccess, hasInvoicingAccess } from '@/server/invoicing/access';
import { encryptKsefToken } from '@/server/invoicing/crypto';
import { nextNumber, RESET_PERIODS, validatePattern } from '@/server/invoicing/numbering';
import { requireId } from '@/server/outreach/access';
import { isValidNip, normalizeNip } from '@/lib/nip';

const KSEF_ENVS: readonly KsefEnv[] = ['test', 'demo', 'prod'];
const KINDS: readonly InvoiceKind[] = ['VAT', 'ZAL', 'ROZ', 'KOR'];

type SellerRow = Prisma.invoice_sellersGetPayload<Record<string, never>>;
type SeriesRow = Prisma.invoice_seriesGetPayload<{ include: { _count: { select: { invoices: true } } } }>;

/**
 * Wraps a procedure with the invoicing access check.
 *
 * @param run - Procedure body.
 * @returns Procedure.
 */
export function invoicing<A, R>(run: (ctx: RpcContext, args: A) => Promise<R>) {
     return procedure<A, R>(async (ctx, args) => {
          assertInvoicingAccess(ctx.user);
          return run(ctx, args);
     });
}

/**
 * @returns Today in Warsaw as "YYYY-MM-DD", the date numbering previews use.
 */
export function todayInWarsaw(): string {
     return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

/**
 * @param value - Anything.
 * @param max - Maximum length.
 * @param label - Field name for the message.
 * @returns Trimmed text or null.
 */
export function optionalText(value: unknown, max: number, label: string): string | null {
     if (value === undefined || value === null) return null;
     if (typeof value !== 'string') throw badRequest(`${label}: nieprawidłowa wartość`);
     const v = value.trim();
     if (v.length > max) throw badRequest(`${label}: maksymalnie ${max} znaków`);
     return v || null;
}

/**
 * @param value - Anything.
 * @param max - Maximum length.
 * @param label - Field name for the message.
 * @returns Trimmed, non-empty text.
 */
export function requiredText(value: unknown, max: number, label: string): string {
     const v = optionalText(value, max, label);
     if (!v) throw badRequest(`${label}: pole wymagane`);
     return v;
}

/**
 * Normalises a bank account: spaces removed, upper case. Polish accounts are
 * 26 digits, optionally with "PL"; foreign IBANs are 15-34 characters.
 *
 * @param value - Account as typed.
 * @returns The account or null.
 */
function bankAccount(value: unknown): string | null {
     const v = optionalText(value, 50, 'Numer rachunku');
     if (!v) return null;
     const acc = v.replace(/\s/g, '').toUpperCase();
     if (/^(PL)?\d{26}$/.test(acc) || /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(acc)) return acc;
     throw badRequest('Numer rachunku: podaj 26 cyfr albo IBAN');
}

/**
 * @param row - Seller row.
 * @returns Seller for the client, without the token.
 */
function toSeller(row: SellerRow): InvoiceSeller {
     return {
          id: row.id,
          name: row.name,
          nip: row.nip,
          address_line1: row.address_line1,
          address_line2: row.address_line2,
          country_code: row.country_code,
          email: row.email,
          phone: row.phone,
          bank_account: row.bank_account,
          bank_name: row.bank_name,
          default_payment_days: row.default_payment_days,
          ksef_env: row.ksef_env as KsefEnv,
          ksef_token_set: !!row.ksef_token_enc,
          ksef_token_set_at: row.ksef_token_set_at?.toISOString() ?? null,
          updated_at: row.updated_at.toISOString(),
     };
}

/**
 * @param row - Series row with the invoice count.
 * @returns Series for the client, with the number the next invoice today would get.
 */
function toSeries(row: SeriesRow): InvoiceSeries {
     let preview: string;
     try {
          preview = nextNumber(row, todayInWarsaw()).number;
     } catch {
          preview = '-';
     }
     return {
          id: row.id,
          name: row.name,
          kind: row.kind as InvoiceKind,
          pattern: row.pattern,
          reset_period: row.reset_period as InvoiceResetPeriod,
          current_period: row.current_period,
          next_number: row.next_number,
          is_default: row.is_default,
          invoice_count: row._count.invoices,
          next_preview: preview,
     };
}

/**
 * Validates seller fields from the client.
 *
 * @param input - Fields as sent.
 * @returns Data for Prisma.
 */
function sellerData(input: Partial<InvoiceSellerInput> | undefined): Omit<Prisma.invoice_sellersUncheckedCreateInput, 'id'> {
     const data = input ?? {};
     const nip = normalizeNip(requiredText(data.nip, 20, 'NIP'));
     if (!isValidNip(nip)) throw badRequest('NIP: nieprawidłowa suma kontrolna');
     const country = (optionalText(data.country_code, 2, 'Kraj') ?? 'PL').toUpperCase();
     if (!/^[A-Z]{2}$/.test(country)) throw badRequest('Kraj: kod ISO, np. PL');
     const days = data.default_payment_days ?? 14;
     if (!Number.isInteger(days) || days < 0 || days > 365) throw badRequest('Termin płatności: od 0 do 365 dni');
     const env = data.ksef_env ?? 'test';
     if (!KSEF_ENVS.includes(env)) throw badRequest('Nieznane środowisko KSeF');
     return {
          name: requiredText(data.name, 240, 'Nazwa'),
          nip,
          address_line1: requiredText(data.address_line1, 160, 'Adres'),
          address_line2: optionalText(data.address_line2, 160, 'Adres, linia 2'),
          country_code: country,
          email: optionalText(data.email, 200, 'E-mail'),
          phone: optionalText(data.phone, 40, 'Telefon'),
          bank_account: bankAccount(data.bank_account),
          bank_name: optionalText(data.bank_name, 120, 'Bank'),
          default_payment_days: days,
          ksef_env: env,
     };
}

/**
 * Validates series fields from the client.
 *
 * @param input - Fields as sent.
 * @returns Validated fields.
 */
function seriesData(input: Partial<InvoiceSeriesInput> | undefined): InvoiceSeriesInput {
     const data = input ?? {};
     const kind = data.kind ?? 'VAT';
     if (!KINDS.includes(kind)) throw badRequest('Nieznany rodzaj faktury');
     const reset = data.reset_period ?? 'year';
     if (!RESET_PERIODS.includes(reset)) throw badRequest('Nieznany okres resetu numeracji');
     return {
          name: requiredText(data.name, 80, 'Nazwa serii'),
          kind,
          pattern: validatePattern(requiredText(data.pattern, 60, 'Wzorzec'), reset),
          reset_period: reset,
          is_default: !!data.is_default,
     };
}

/**
 * @param ctx - Context.
 * @returns The seller (INTR).
 * @throws 404 when the seller data has not been saved yet.
 */
export async function requireSeller({ db }: RpcContext): Promise<SellerRow> {
     const seller = await db.invoice_sellers.findFirst({ orderBy: { created_at: 'asc' } });
     if (!seller) throw notFound('Najpierw zapisz dane sprzedawcy');
     return seller;
}

const SERIES_INCLUDE = { _count: { select: { invoices: true } } } as const;

/**
 * Maps a unique violation on (seller_id, name) to a readable message.
 *
 * @param fn - Write to run.
 * @returns What `fn` returns.
 */
async function uniqueSeriesName<T>(fn: () => Promise<T>): Promise<T> {
     try {
          return await fn();
     } catch (e) {
          if ((e as { code?: string }).code === 'P2002') throw conflict('Seria o tej nazwie już istnieje');
          throw e;
     }
}

export const invoicingProcedures = {
     /** Whether the caller sees the invoicing module (menu entry). Never throws. */
     getInvoicingAccess: procedure<void, { allowed: boolean }>(async ({ user }) => ({ allowed: hasInvoicingAccess(user) })),

     /** INTR's seller data, or null before the first save. */
     getInvoiceSeller: invoicing<void, InvoiceSeller | null>(async ({ db }) => {
          const row = await db.invoice_sellers.findFirst({ orderBy: { created_at: 'asc' } });
          return row ? toSeller(row) : null;
     }),

     /**
      * Saves the seller data. A change of KSeF environment drops the stored token,
      * because a token belongs to one environment.
      */
     saveInvoiceSeller: invoicing<Partial<InvoiceSellerInput>, InvoiceSeller>(async ({ db }, input) => {
          const data = sellerData(input);
          const existing = await db.invoice_sellers.findFirst({ orderBy: { created_at: 'asc' } });
          if (!existing) return toSeller(await db.invoice_sellers.create({ data }));
          const envChanged = existing.ksef_env !== data.ksef_env;
          const row = await db.invoice_sellers.update({
               where: { id: existing.id },
               data: { ...data, updated_at: new Date(), ...(envChanged ? { ksef_token_enc: null, ksef_token_set_at: null } : {}) },
          });
          return toSeller(row);
     }),

     /** Stores the KSeF token, encrypted. It is never returned. */
     setInvoiceKsefToken: invoicing<{ token: string }, InvoiceSeller>(async (ctx, args) => {
          const token = typeof args?.token === 'string' ? args.token.trim() : '';
          if (token.length < 20 || token.length > 2000 || /\s/.test(token)) throw badRequest('Token KSeF: wklej cały token, bez spacji');
          const seller = await requireSeller(ctx);
          const row = await ctx.db.invoice_sellers.update({
               where: { id: seller.id },
               data: { ksef_token_enc: encryptKsefToken(token), ksef_token_set_at: new Date(), updated_at: new Date() },
          });
          return toSeller(row);
     }),

     /** Removes the stored KSeF token. */
     clearInvoiceKsefToken: invoicing<void, InvoiceSeller>(async (ctx) => {
          const seller = await requireSeller(ctx);
          const row = await ctx.db.invoice_sellers.update({ where: { id: seller.id }, data: { ksef_token_enc: null, ksef_token_set_at: null, updated_at: new Date() } });
          return toSeller(row);
     }),

     /** Numbering series of the seller, defaults first. */
     getInvoiceSeries: invoicing<void, InvoiceSeries[]>(async ({ db }) => {
          const rows = await db.invoice_series.findMany({ orderBy: [{ kind: 'asc' }, { is_default: 'desc' }, { name: 'asc' }], include: SERIES_INCLUDE });
          return rows.map(toSeries);
     }),

     /** Adds a series. A new default takes over from the old default of the same kind. */
     createInvoiceSeries: invoicing<Partial<InvoiceSeriesInput>, InvoiceSeries>(async (ctx, input) => {
          const data = seriesData(input);
          const seller = await requireSeller(ctx);
          return uniqueSeriesName(() =>
               ctx.db.$transaction(async (tx) => {
                    if (data.is_default) await tx.invoice_series.updateMany({ where: { seller_id: seller.id, kind: data.kind, is_default: true }, data: { is_default: false } });
                    const row = await tx.invoice_series.create({ data: { ...data, seller_id: seller.id }, include: SERIES_INCLUDE });
                    return toSeries(row);
               }),
          );
     }),

     /**
      * Changes a series. Kind, pattern and reset period are locked once an invoice
      * uses the series, so numbers already issued stay consistent.
      */
     updateInvoiceSeries: invoicing<{ id: string; data: Partial<InvoiceSeriesInput> }, InvoiceSeries>(async ({ db }, args) => {
          const id = requireId(args?.id, 'series id');
          const current = await db.invoice_series.findUnique({ where: { id }, include: SERIES_INCLUDE });
          if (!current) throw notFound('Numbering series not found');
          const data = seriesData({ ...toSeries(current), ...args.data });
          const locked = current._count.invoices > 0;
          if (locked && (data.kind !== current.kind || data.pattern !== current.pattern || data.reset_period !== current.reset_period)) {
               throw conflict('Seria ma już faktury: rodzaju, wzorca i resetu nie można zmienić. Dodaj nową serię.');
          }
          return uniqueSeriesName(() =>
               db.$transaction(async (tx) => {
                    if (data.is_default) await tx.invoice_series.updateMany({ where: { seller_id: current.seller_id, kind: data.kind, is_default: true, NOT: { id } }, data: { is_default: false } });
                    const row = await tx.invoice_series.update({ where: { id }, data: { ...data, updated_at: new Date() }, include: SERIES_INCLUDE });
                    return toSeries(row);
               }),
          );
     }),

     /** Deletes a series that no invoice uses. */
     deleteInvoiceSeries: invoicing<string, { id: string }>(async ({ db }, rawId) => {
          const id = requireId(rawId, 'series id');
          const current = await db.invoice_series.findUnique({ where: { id }, include: SERIES_INCLUDE });
          if (!current) throw notFound('Numbering series not found');
          if (current._count.invoices > 0) throw conflict('Seria ma faktury i nie można jej usunąć');
          await db.invoice_series.delete({ where: { id } });
          return { id };
     }),
};
