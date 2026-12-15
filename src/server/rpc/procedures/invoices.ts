/**
 * Invoices (NG-50, F2): drafts, issuing with gap-free numbering, payment,
 * and the KSeF state the worker maintains. Only the invoicing account may
 * call these (404 for everyone else).
 *
 * Totals follow FA(3): VAT from the net sum per rate; an advance invoice
 * states the advance split over the order's rates; a settlement states what
 * remains after its advances; a correction states the differences.
 *
 * @module server/rpc/procedures/invoices
 */

import type { Prisma } from '@/generated/prisma/client';
import { advanceTotals, correctionTotals, computeTotals, formatAmount, lineNet, percentOf, settlementTotals, toScaled, type Fa3Line, type Fa3Totals, type Fa3VatRate } from '@nokan/ksef';
import type { InvoiceDetail, InvoiceDraftInput, InvoiceKind, InvoiceKsefStatus, InvoiceLine, InvoiceLineInput, InvoicePaymentMethod, InvoiceRef, InvoiceStatus, InvoiceSummary, InvoiceVatRate } from '@/app/types/invoicingTypes';
import type { RpcContext } from '../procedure';
import { badRequest, conflict, notFound } from '../errors';
import { invoicing, optionalText, requiredText, requireSeller, todayInWarsaw } from './invoicing';
import { allocateNumber, NUMBERING_TX_OPTIONS } from '@/server/invoicing/numbering';
import { toFa3Line } from '@/server/invoicing/fa3Mapping';
import { loadInvoicePdfData } from '@/server/invoicing/pdf/data';
import { renderInvoicePdf } from '@/server/invoicing/pdf/render';
import { pdfFileName, resendInvoiceMailer, sendInvoiceMail, type InvoiceMailer } from '@/server/invoicing/mail';
import { requireId } from '@/server/outreach/access';
import { isValidNip, normalizeNip } from '@/lib/nip';

const KINDS: readonly InvoiceKind[] = ['VAT', 'ZAL', 'ROZ', 'KOR'];
const RATES: readonly InvoiceVatRate[] = ['23', '8', '5', '0 KR', '0 WDT', '0 EX', 'zw', 'np I', 'np II', 'oo'];
const RATE_PERCENT: Record<InvoiceVatRate, number> = { '23': 23, '8': 8, '5': 5, '0 KR': 0, '0 WDT': 0, '0 EX': 0, zw: 0, 'np I': 0, 'np II': 0, oo: 0 };
const METHODS: readonly InvoicePaymentMethod[] = ['transfer', 'cash', 'card', 'other'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_LINES = 500;

const DETAIL_INCLUDE = {
     invoice_lines: { orderBy: { position: 'asc' } },
     corrects: { include: { invoice_lines: true } },
     advances_used: { include: { advance_invoice: { include: { invoice_lines: true } } } },
} satisfies Prisma.invoicesInclude;

type DetailRow = Prisma.invoicesGetPayload<{ include: typeof DETAIL_INCLUDE }>;
type InvoiceRow = Prisma.invoicesGetPayload<Record<string, never>>;
type RefRow = Pick<InvoiceRow, 'id' | 'number' | 'kind' | 'issue_date' | 'gross_total' | 'ksef_number'>;

/**
 * @param d - Date column.
 * @returns "YYYY-MM-DD" or null.
 */
const ymd = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/**
 * @param row - Invoice row.
 * @returns List entry.
 */
function toSummary(row: InvoiceRow): InvoiceSummary {
     return {
          id: row.id,
          kind: row.kind as InvoiceKind,
          number: row.number,
          status: row.status as InvoiceStatus,
          issue_date: ymd(row.issue_date),
          due_date: ymd(row.due_date),
          buyer_name: row.buyer_name,
          buyer_nip: row.buyer_nip,
          currency: row.currency,
          net_total: row.net_total.toFixed(2),
          vat_total: row.vat_total.toFixed(2),
          gross_total: row.gross_total.toFixed(2),
          ksef_status: row.ksef_status as InvoiceKsefStatus,
          ksef_number: row.ksef_number,
          ksef_error: row.ksef_error,
          paid_at: row.paid_at?.toISOString() ?? null,
          created_at: row.created_at.toISOString(),
     };
}

/**
 * @param row - Referenced invoice.
 * @returns Short reference.
 */
function toRef(row: RefRow): InvoiceRef {
     return { id: row.id, number: row.number, kind: row.kind as InvoiceKind, issue_date: ymd(row.issue_date), gross_total: row.gross_total.toFixed(2), ksef_number: row.ksef_number };
}

/**
 * @param row - Invoice with relations.
 * @returns Detail view.
 */
function toDetail(row: DetailRow): InvoiceDetail {
     return {
          ...toSummary(row),
          series_id: row.series_id,
          sale_date: ymd(row.sale_date),
          payment_method: row.payment_method as InvoicePaymentMethod,
          exchange_rate: row.exchange_rate?.toString() ?? null,
          crm_company_id: row.crm_company_id,
          deal_id: row.deal_id,
          buyer_address_line1: row.buyer_address_line1,
          buyer_address_line2: row.buyer_address_line2,
          buyer_country: row.buyer_country,
          buyer_email: row.buyer_email,
          buyer_is_company: row.buyer_is_company,
          notes: row.notes,
          correction_reason: row.correction_reason,
          corrects: row.corrects ? toRef(row.corrects) : null,
          advances: row.advances_used.map((a) => toRef(a.advance_invoice)),
          lines: row.invoice_lines.map(
               (l): InvoiceLine => ({
                    id: l.id,
                    position: l.position,
                    name: l.name,
                    quantity: l.quantity.toString(),
                    unit: l.unit,
                    unit_net: l.unit_net.toString(),
                    vat_rate: l.vat_rate as InvoiceVatRate,
                    pkwiu: l.pkwiu,
                    gtu: l.gtu,
                    net: l.net.toFixed(2),
                    vat: l.vat.toFixed(2),
                    gross: l.gross.toFixed(2),
               }),
          ),
          ksef_sent_at: row.ksef_sent_at?.toISOString() ?? null,
          ksef_accepted_at: row.ksef_accepted_at?.toISOString() ?? null,
          has_upo: Boolean(row.ksef_upo),
          mailed_at: row.mailed_at?.toISOString() ?? null,
          mailed_to: row.mailed_to,
          mail_error: row.mail_error,
     };
}

/**
 * @param value - Anything.
 * @param label - Field name.
 * @returns "YYYY-MM-DD" or null.
 */
function optionalDate(value: unknown, label: string): string | null {
     if (value === undefined || value === null || value === '') return null;
     if (typeof value !== 'string' || !DATE_RE.test(value) || Number.isNaN(Date.parse(value))) throw badRequest(`${label}: nieprawidłowa data`);
     return value;
}

/**
 * @param value - Anything.
 * @param label - Field name.
 * @param scale - Fraction digits allowed.
 * @param allowZero - Whether 0 is fine.
 * @returns Normalised positive decimal text.
 */
function decimal(value: unknown, label: string, scale: number, allowZero = false): string {
     const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim().replace(',', '.') : '';
     if (!new RegExp(`^\\d{1,12}(\\.\\d{1,${scale}})?$`).test(text)) throw badRequest(`${label}: nieprawidłowa kwota`);
     if (!allowZero && Number(text) === 0) throw badRequest(`${label}: musi być większe od zera`);
     return text;
}

/** A line checked and with its values, ready to store. */
interface StoredLineData {
     position: number;
     name: string;
     quantity: string;
     unit: string;
     unit_net: string;
     vat_rate: InvoiceVatRate;
     pkwiu: string | null;
     gtu: string | null;
     net: string;
     vat: string;
     gross: string;
}

/**
 * Checks the lines and computes each line's net, VAT and gross.
 *
 * @param input - Lines as sent.
 * @returns Lines to store.
 */
export function checkLines(input: unknown): StoredLineData[] {
     if (!Array.isArray(input)) throw badRequest('Pozycje: nieprawidłowa lista');
     if (input.length > MAX_LINES) throw badRequest(`Pozycje: maksymalnie ${MAX_LINES}`);
     return input.map((raw: Partial<InvoiceLineInput>, i) => {
          const label = `Pozycja ${i + 1}`;
          const rate = raw?.vat_rate as InvoiceVatRate;
          if (!RATES.includes(rate)) throw badRequest(`${label}: nieprawidłowa stawka VAT`);
          const gtu = optionalText(raw?.gtu, 6, `${label}: GTU`);
          if (gtu && !/^GTU_(0[1-9]|1[0-3])$/.test(gtu)) throw badRequest(`${label}: GTU w formacie GTU_01..GTU_13`);
          const line = {
               position: i + 1,
               name: requiredText(raw?.name, 512, `${label}: nazwa`),
               quantity: decimal(raw?.quantity, `${label}: ilość`, 4),
               unit: optionalText(raw?.unit, 20, `${label}: jednostka`) ?? 'szt.',
               unit_net: decimal(raw?.unit_net, `${label}: cena netto`, 4, true),
               vat_rate: rate,
               pkwiu: optionalText(raw?.pkwiu, 50, `${label}: PKWiU`),
               gtu,
          };
          const net = lineNet({ name: line.name, quantity: line.quantity, unitNet: line.unit_net, vatRate: rate as Fa3VatRate });
          const vat = percentOf(net, RATE_PERCENT[rate]);
          return { ...line, net: formatAmount(net), vat: formatAmount(vat), gross: formatAmount(net + vat) };
     });
}

/**
 * @param lines - Lines to store.
 * @returns Builder lines.
 */
const fa3Lines = (lines: StoredLineData[]): Fa3Line[] => lines.map((l) => toFa3Line(l));

/**
 * @param lines - Stored lines of another invoice.
 * @returns Builder lines in order.
 */
const storedFa3Lines = (lines: Array<Parameters<typeof toFa3Line>[0]>) => [...lines].sort((a, b) => a.position - b.position).map(toFa3Line);

/**
 * @param totals - Totals in grosze.
 * @returns Totals as stored.
 */
const totalsData = (totals: Fa3Totals) => ({ net_total: formatAmount(totals.net), vat_total: formatAmount(totals.vat), gross_total: formatAmount(totals.gross) });

/** References a draft points to, loaded for checks and totals. */
interface DraftRefs {
     corrects: Prisma.invoicesGetPayload<{ include: { invoice_lines: true } }> | null;
     advances: Array<Prisma.invoicesGetPayload<{ include: { invoice_lines: true } }>>;
}

/**
 * Loads and checks the invoice a correction corrects and the advances a
 * settlement settles: they must be issued, of the right kind and seller.
 *
 * @param ctx - RPC context.
 * @param sellerId - Seller.
 * @param kind - Draft kind.
 * @param input - Draft input.
 * @param selfId - The draft itself, which cannot point to itself.
 * @returns Loaded references.
 */
async function loadRefs(ctx: RpcContext, sellerId: string, kind: InvoiceKind, input: InvoiceDraftInput, selfId: string | null): Promise<DraftRefs> {
     const refs: DraftRefs = { corrects: null, advances: [] };
     if (kind === 'KOR') {
          const id = requireId(input.corrects_id, 'corrected invoice');
          if (id === selfId) throw badRequest('Faktura nie może korygować samej siebie');
          const row = await ctx.db.invoices.findFirst({ where: { id, seller_id: sellerId }, include: { invoice_lines: true } });
          if (!row) throw notFound('Nie ma faktury korygowanej');
          if (row.status === 'draft' || row.status === 'cancelled') throw badRequest('Korygować można tylko wystawioną fakturę');
          if (row.kind !== 'VAT' && row.kind !== 'KOR') throw badRequest('Korekta faktury zaliczkowej lub rozliczeniowej nie jest jeszcze obsługiwana');
          refs.corrects = row;
     }
     if (kind === 'ROZ') {
          const ids = Array.isArray(input.advance_ids) ? [...new Set(input.advance_ids.map((v) => requireId(v, 'advance invoice')))] : [];
          if (!ids.length) throw badRequest('Faktura rozliczeniowa potrzebuje co najmniej jednej faktury zaliczkowej');
          const rows = await ctx.db.invoices.findMany({ where: { id: { in: ids }, seller_id: sellerId }, include: { invoice_lines: true } });
          if (rows.length !== ids.length) throw notFound('Nie ma którejś z faktur zaliczkowych');
          for (const r of rows) {
               if (r.kind !== 'ZAL' || r.status === 'draft' || r.status === 'cancelled') throw badRequest(`${r.number ?? 'Szkic'}: to nie jest wystawiona faktura zaliczkowa`);
          }
          refs.advances = rows;
     }
     return refs;
}

/**
 * Totals of a draft by kind.
 *
 * @param kind - Kind.
 * @param lines - Lines of the draft.
 * @param refs - Corrected invoice and advances.
 * @param advanceGross - ZAL: advance amount.
 * @returns Totals in grosze.
 */
function draftTotals(kind: InvoiceKind, lines: StoredLineData[], refs: DraftRefs, advanceGross: string | null): Fa3Totals {
     try {
          switch (kind) {
               case 'VAT':
                    return computeTotals(fa3Lines(lines));
               case 'ZAL':
                    return advanceTotals(fa3Lines(lines), toScaled(advanceGross ?? '0', 2));
               case 'ROZ':
                    return settlementTotals(
                         fa3Lines(lines),
                         refs.advances.map((a) => {
                              const t = advanceTotals(storedFa3Lines(a.invoice_lines), toScaled(a.gross_total.toFixed(2), 2));
                              return { number: a.number ?? '', byRate: t.byRate.map((r) => ({ rate: r.rate, net: formatAmount(r.net), vat: formatAmount(r.vat) })) };
                         }),
                    );
               case 'KOR':
                    return correctionTotals(storedFa3Lines(refs.corrects?.invoice_lines ?? []), fa3Lines(lines));
          }
     } catch (err) {
          throw badRequest(err instanceof Error ? err.message : 'Nie można policzyć sum');
     }
}

/**
 * Checks a draft and builds what to store.
 *
 * @param ctx - RPC context.
 * @param input - Draft as sent.
 * @param selfId - Existing draft id, when updating.
 * @returns Invoice fields, lines and advance links.
 */
async function draftData(ctx: RpcContext, input: InvoiceDraftInput, selfId: string | null) {
     if (!input || typeof input !== 'object') throw badRequest('Nieprawidłowe dane faktury');
     const seller = await requireSeller(ctx);
     const kind = input.kind;
     if (!KINDS.includes(kind)) throw badRequest('Nieprawidłowy rodzaj faktury');
     const lines = checkLines(input.lines ?? []);
     if (!lines.length && kind !== 'KOR') throw badRequest('Faktura potrzebuje co najmniej jednej pozycji');

     let seriesId: string | null = null;
     if (input.series_id) {
          seriesId = requireId(input.series_id, 'series');
          const series = await ctx.db.invoice_series.findFirst({ where: { id: seriesId, seller_id: seller.id } });
          if (!series) throw notFound('Nie ma takiej serii numeracji');
          if (series.kind !== kind) throw badRequest('Seria numeracji jest dla innego rodzaju faktur');
     }

     const currency = (input.currency ?? 'PLN').toUpperCase();
     if (!/^[A-Z]{3}$/.test(currency)) throw badRequest('Waluta: kod ISO 4217, np. PLN, EUR');
     const exchangeRate = currency === 'PLN' ? null : input.exchange_rate ? decimal(input.exchange_rate, 'Kurs waluty', 6) : null;
     const method = input.payment_method ?? 'transfer';
     if (!METHODS.includes(method)) throw badRequest('Nieprawidłowa forma płatności');

     let buyer = {
          name: optionalText(input.buyer_name, 512, 'Nabywca'),
          nip: optionalText(input.buyer_nip, 30, 'NIP nabywcy'),
          line1: optionalText(input.buyer_address_line1, 512, 'Adres nabywcy'),
          line2: optionalText(input.buyer_address_line2, 512, 'Adres nabywcy (2)'),
          country: (optionalText(input.buyer_country, 2, 'Kraj nabywcy') ?? 'PL').toUpperCase(),
          email: optionalText(input.buyer_email, 255, 'E-mail nabywcy'),
     };
     const companyId = input.crm_company_id ? requireId(input.crm_company_id, 'company') : null;
     if (companyId) {
          const company = await ctx.db.crm_companies.findUnique({ where: { id: companyId } });
          if (!company) throw notFound('Nie ma takiej firmy w CRM');
          const [first, ...rest] = (company.billing_address || company.address || '').split(/\r?\n|,\s*(?=\d{2}-\d{3})/).map((s) => s.trim()).filter(Boolean);
          buyer = {
               name: buyer.name ?? company.name,
               nip: buyer.nip ?? company.nip,
               line1: buyer.line1 ?? first ?? null,
               line2: buyer.line2 ?? (rest.join(', ') || null),
               country: input.buyer_country ? buyer.country : company.billing_country || 'PL',
               email: buyer.email ?? company.email,
          };
     }
     if (!buyer.name) throw badRequest('Nabywca: pole wymagane');
     const isCompany = input.buyer_is_company ?? true;
     if (isCompany && buyer.country === 'PL' && buyer.nip) {
          const nip = normalizeNip(buyer.nip);
          if (!isValidNip(nip)) throw badRequest('NIP nabywcy jest nieprawidłowy');
          buyer.nip = nip;
     }

     const refs = await loadRefs(ctx, seller.id, kind, input, selfId);
     const advanceGross = kind === 'ZAL' ? decimal(input.advance_gross, 'Kwota zaliczki', 2) : null;
     const totals = draftTotals(kind, lines, refs, advanceGross);

     const data = {
          seller_id: seller.id,
          series_id: seriesId,
          kind,
          issue_date: optionalDate(input.issue_date, 'Data wystawienia') ? new Date(input.issue_date as string) : null,
          sale_date: optionalDate(input.sale_date, 'Data sprzedaży') ? new Date(input.sale_date as string) : null,
          due_date: optionalDate(input.due_date, 'Termin płatności') ? new Date(input.due_date as string) : null,
          payment_method: method,
          currency,
          exchange_rate: exchangeRate,
          buyer_name: buyer.name,
          buyer_nip: buyer.nip,
          buyer_address_line1: buyer.line1,
          buyer_address_line2: buyer.line2,
          buyer_country: buyer.country,
          buyer_email: buyer.email,
          buyer_is_company: isCompany,
          crm_company_id: companyId,
          deal_id: input.deal_id ? requireId(input.deal_id, 'deal') : null,
          notes: optionalText(input.notes, 3500, 'Uwagi'),
          corrects_id: refs.corrects?.id ?? null,
          correction_reason: kind === 'KOR' ? optionalText(input.correction_reason, 256, 'Przyczyna korekty') : null,
          ...totalsData(totals),
          updated_at: new Date(),
     };
     const advanceLinks = refs.advances.map((a) => ({ advance_invoice_id: a.id, amount_gross: a.gross_total }));
     return { data, lines, advanceLinks };
}

/**
 * @param ctx - RPC context.
 * @param id - Invoice id.
 * @returns The invoice with relations.
 */
async function loadDetail(ctx: RpcContext, id: string): Promise<InvoiceDetail> {
     const row = await ctx.db.invoices.findUnique({ where: { id }, include: DETAIL_INCLUDE });
     if (!row) throw notFound('Nie ma takiej faktury');
     return toDetail(row);
}

/**
 * @param ctx - RPC context.
 * @param rawId - Invoice id.
 * @returns The draft row.
 * @throws 409 when the invoice is no longer a draft.
 */
async function requireDraft(ctx: RpcContext, rawId: unknown): Promise<InvoiceRow> {
     const id = requireId(rawId, 'invoice');
     const row = await ctx.db.invoices.findUnique({ where: { id } });
     if (!row) throw notFound('Nie ma takiej faktury');
     if (row.status !== 'draft') throw conflict('Wystawionej faktury nie można zmienić; wystaw korektę');
     return row;
}

/**
 * Days after a date, as a date column.
 *
 * @param day - "YYYY-MM-DD".
 * @param days - Days to add.
 * @returns Date at UTC midnight.
 */
function addDays(day: string, days: number): Date {
     const d = new Date(`${day}T00:00:00Z`);
     d.setUTCDate(d.getUTCDate() + days);
     return d;
}

/** Sender used by {@link invoicesProcedures}; tests swap it with {@link setInvoiceMailer}. */
let mailerOverride: InvoiceMailer | null = null;

/**
 * @returns The e-mail sender in use.
 */
function invoiceMailer(): InvoiceMailer {
     return mailerOverride ?? resendInvoiceMailer;
}

/**
 * Replaces the e-mail sender (tests only).
 *
 * @param mailer - Sender, or null for Resend.
 */
export function setInvoiceMailer(mailer: InvoiceMailer | null): void {
     mailerOverride = mailer;
}

export const invoicesProcedures = {
     /** Invoices, newest first, with optional filters. */
     listInvoices: invoicing<{ status?: InvoiceStatus; kind?: InvoiceKind; ksef_status?: InvoiceKsefStatus; q?: string } | undefined, InvoiceSummary[]>(async ({ db }, args) => {
          const q = args?.q?.trim();
          const rows = await db.invoices.findMany({
               where: {
                    ...(args?.status ? { status: args.status } : {}),
                    ...(args?.kind ? { kind: args.kind } : {}),
                    ...(args?.ksef_status ? { ksef_status: args.ksef_status } : {}),
                    ...(q ? { OR: [{ number: { contains: q, mode: 'insensitive' } }, { buyer_name: { contains: q, mode: 'insensitive' } }, { buyer_nip: { contains: q } }, { ksef_number: { contains: q } }] } : {}),
               },
               orderBy: [{ issue_date: { sort: 'desc', nulls: 'first' } }, { created_at: 'desc' }],
               take: 500,
          });
          return rows.map(toSummary);
     }),

     /** One invoice with lines and references. */
     getInvoice: invoicing<string, InvoiceDetail>(async (ctx, rawId) => loadDetail(ctx, requireId(rawId, 'invoice'))),

     /** Creates a draft. */
     createInvoiceDraft: invoicing<InvoiceDraftInput, InvoiceDetail>(async (ctx, input) => {
          const { data, lines, advanceLinks } = await draftData(ctx, input, null);
          const row = await ctx.db.invoices.create({
               data: { ...data, created_by: ctx.user.id, invoice_lines: { create: lines }, advances_used: { create: advanceLinks } },
          });
          return loadDetail(ctx, row.id);
     }),

     /** Replaces a draft's content. */
     updateInvoiceDraft: invoicing<{ id: string; data: InvoiceDraftInput }, InvoiceDetail>(async (ctx, args) => {
          const draft = await requireDraft(ctx, args?.id);
          const { data, lines, advanceLinks } = await draftData(ctx, args.data, draft.id);
          await ctx.db.$transaction(async (tx) => {
               const locked = await tx.$queryRaw<Array<{ status: string }>>`SELECT status FROM invoices WHERE id = ${draft.id}::uuid FOR UPDATE`;
               if (locked[0]?.status !== 'draft') throw conflict('Faktura została już wystawiona');
               await tx.invoice_lines.deleteMany({ where: { invoice_id: draft.id } });
               await tx.invoice_advance_links.deleteMany({ where: { final_invoice_id: draft.id } });
               await tx.invoices.update({ where: { id: draft.id }, data: { ...data, invoice_lines: { create: lines }, advances_used: { create: advanceLinks } } });
          });
          return loadDetail(ctx, draft.id);
     }),

     /** Deletes a draft (issued invoices cannot be deleted). */
     deleteInvoiceDraft: invoicing<string, { id: string }>(async (ctx, rawId) => {
          const draft = await requireDraft(ctx, rawId);
          await ctx.db.invoices.delete({ where: { id: draft.id } });
          return { id: draft.id };
     }),

     /**
      * Issues a draft: number from its series (or the default series of its
      * kind), dates filled in, totals recomputed, queued for KSeF. Number
      * allocation and the status change are one transaction, so no gaps.
      */
     issueInvoice: invoicing<string, InvoiceDetail>(async (ctx, rawId) => {
          const draft = await requireDraft(ctx, rawId);
          const seller = await requireSeller(ctx);
          const today = todayInWarsaw();
          const issueDate = ymd(draft.issue_date) ?? today;
          const series = draft.series_id
               ? await ctx.db.invoice_series.findUnique({ where: { id: draft.series_id } })
               : await ctx.db.invoice_series.findFirst({ where: { seller_id: seller.id, kind: draft.kind, is_default: true } });
          if (!series) throw badRequest(`Brak domyślnej serii numeracji dla faktur ${draft.kind}; dodaj ją w ustawieniach`);

          // recompute from the current state of the references (e.g. an advance corrected meanwhile)
          const detail = await loadDetail(ctx, draft.id);
          const recheck = await draftData(
               ctx,
               { ...detail, kind: detail.kind, lines: detail.lines, corrects_id: detail.corrects?.id ?? null, advance_ids: detail.advances.map((a) => a.id), advance_gross: detail.kind === 'ZAL' ? detail.gross_total : null },
               draft.id,
          );

          await ctx.db.$transaction(async (tx) => {
               const locked = await tx.$queryRaw<Array<{ status: string }>>`SELECT status FROM invoices WHERE id = ${draft.id}::uuid FOR UPDATE`;
               if (locked[0]?.status !== 'draft') throw conflict('Faktura została już wystawiona');
               const { number } = await allocateNumber(tx, series.id, issueDate);
               await tx.invoices.update({
                    where: { id: draft.id },
                    data: {
                         net_total: recheck.data.net_total,
                         vat_total: recheck.data.vat_total,
                         gross_total: recheck.data.gross_total,
                         series_id: series.id,
                         number,
                         status: 'issued',
                         issue_date: new Date(issueDate),
                         due_date: draft.due_date ?? (draft.payment_method === 'transfer' ? addDays(issueDate, seller.default_payment_days) : null),
                         issued_at: new Date(),
                         issued_by: ctx.user.id,
                         ksef_status: 'pending',
                         ksef_attempts: 0,
                         ksef_next_attempt_at: null,
                         updated_at: new Date(),
                    },
               });
          }, NUMBERING_TX_OPTIONS);
          return loadDetail(ctx, draft.id);
     }),

     /** Marks an issued invoice paid (with a date) or unpaid again. */
     setInvoicePaid: invoicing<{ id: string; paid: boolean; paid_on?: string | null }, InvoiceDetail>(async (ctx, args) => {
          const id = requireId(args?.id, 'invoice');
          const row = await ctx.db.invoices.findUnique({ where: { id } });
          if (!row) throw notFound('Nie ma takiej faktury');
          if (row.status === 'draft' || row.status === 'cancelled') throw conflict('Opłacić można tylko wystawioną fakturę');
          const paidOn = optionalDate(args.paid_on, 'Data zapłaty') ?? todayInWarsaw();
          await ctx.db.invoices.update({ where: { id }, data: args.paid ? { status: 'paid', paid_at: new Date(`${paidOn}T12:00:00Z`), updated_at: new Date() } : { status: 'issued', paid_at: null, updated_at: new Date() } });
          return loadDetail(ctx, id);
     }),

     /** Queues an invoice that failed or was rejected for another KSeF try. */
     retryInvoiceKsef: invoicing<string, InvoiceDetail>(async (ctx, rawId) => {
          const id = requireId(rawId, 'invoice');
          const row = await ctx.db.invoices.findUnique({ where: { id } });
          if (!row) throw notFound('Nie ma takiej faktury');
          if (row.ksef_status !== 'error' && row.ksef_status !== 'rejected') throw conflict('Ponowić można tylko fakturę z błędem lub odrzuconą przez KSeF');
          await ctx.db.invoices.update({ where: { id }, data: { ksef_status: 'pending', ksef_attempts: 0, ksef_next_attempt_at: null, ksef_error: null, ksef_session_ref: null, ksef_ref: null, updated_at: new Date() } });
          await ctx.db.ksef_events.create({ data: { invoice_id: id, operation: 'retry', message: `Ponowienie przez ${ctx.user.email ?? ctx.user.id}` } });
          return loadDetail(ctx, id);
     }),

     /** PDF of an issued invoice with the KSeF QR code, as Base64. */
     getInvoicePdf: invoicing<string, { fileName: string; base64: string }>(async (ctx, rawId) => {
          const data = await loadInvoicePdfData(ctx.db, requireId(rawId, 'invoice')).catch((err: unknown) => {
               throw conflict(err instanceof Error ? err.message : 'Nie da się utworzyć PDF');
          });
          if (!data) throw notFound('Nie ma takiej faktury');
          const pdf = await renderInvoicePdf(data);
          return { fileName: pdfFileName(data.number), base64: Buffer.from(pdf).toString('base64') };
     }),

     /** E-mails the PDF to the buyer, or to another address. */
     sendInvoiceEmail: invoicing<{ id: string; to?: string }, InvoiceDetail>(async (ctx, args) => {
          const id = requireId(args?.id, 'invoice');
          const row = await ctx.db.invoices.findUnique({ where: { id }, select: { status: true } });
          if (!row) throw notFound('Nie ma takiej faktury');
          if (row.status === 'draft') throw conflict('Najpierw wystaw fakturę');
          const to = optionalText(args.to, 320, 'Adres e-mail');
          if (to && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw badRequest('Nieprawidłowy adres e-mail');
          const result = await sendInvoiceMail(ctx.db, id, invoiceMailer(), to ?? undefined);
          if (!result.sent) throw conflict(result.reason);
          return loadDetail(ctx, id);
     }),

     /** FA(3) XML as sent to KSeF, or the UPO. */
     getInvoiceKsefDocument: invoicing<{ id: string; document: 'xml' | 'upo' }, { fileName: string; content: string }>(async (ctx, args) => {
          const id = requireId(args?.id, 'invoice');
          const row = await ctx.db.invoices.findUnique({ where: { id }, select: { number: true, ksef_xml: true, ksef_upo: true } });
          if (!row) throw notFound('Nie ma takiej faktury');
          const content = args.document === 'upo' ? row.ksef_upo : row.ksef_xml;
          if (!content) throw notFound(args.document === 'upo' ? 'UPO jeszcze nie ma' : 'Faktura nie została jeszcze wysłana');
          const base = (row.number ?? 'faktura').replace(/[^\w.-]+/g, '_');
          return { fileName: `${base}${args.document === 'upo' ? '_UPO' : ''}.xml`, content };
     }),
};
