/**
 * Invoice numbering: patterns, reset periods and gapless allocation. A number
 * is taken inside the transaction that issues the invoice, with the series row
 * locked (SELECT ... FOR UPDATE), so two parallel issues never get the same
 * number and a rolled-back issue leaves no gap.
 *
 * Pattern tokens: {n} sequence, {MM} month, {YYYY} year, {YY} two-digit year.
 *
 * @module server/invoicing/numbering
 */

import type { Db } from '@/server/db/client';
import { badRequest, notFound } from '@/server/rpc/errors';

/** When the sequence starts again from 1. */
export type ResetPeriod = 'year' | 'month' | 'never';

/** Every reset period. */
export const RESET_PERIODS: readonly ResetPeriod[] = ['year', 'month', 'never'];

/** Prisma transaction client. */
export type Tx = Parameters<Parameters<Db['$transaction']>[0]>[0];

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Splits a date-only string.
 *
 * @param date - "YYYY-MM-DD".
 * @returns Year and month as strings.
 * @throws 400 when the date is malformed.
 */
function parts(date: string): { year: string; month: string } {
     const m = DATE_RE.exec(date);
     if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) throw badRequest('Nieprawidłowa data wystawienia');
     return { year: m[1], month: m[2] };
}

/**
 * @param reset - Reset period of the series.
 * @param issueDate - "YYYY-MM-DD".
 * @returns Period key, e.g. "2026", "2026-12" or "all".
 */
export function periodKey(reset: ResetPeriod, issueDate: string): string {
     const { year, month } = parts(issueDate);
     if (reset === 'year') return year;
     if (reset === 'month') return `${year}-${month}`;
     return 'all';
}

/**
 * Checks a pattern against its reset period: without the year (or the month for
 * monthly series) in the pattern, numbers would repeat after a reset.
 *
 * @param pattern - e.g. "FV/{n}/{MM}/{YYYY}".
 * @param reset - Reset period.
 * @returns The trimmed pattern.
 * @throws 400 when the pattern cannot give unique numbers.
 */
export function validatePattern(pattern: string, reset: ResetPeriod): string {
     const p = pattern.trim();
     if (!p || p.length > 60) throw badRequest('Wzorzec numeru musi mieć od 1 do 60 znaków');
     if (!p.includes('{n}')) throw badRequest('Wzorzec numeru musi zawierać {n}');
     const unknown = p.match(/\{[^}]*\}/g)?.filter((t) => !['{n}', '{MM}', '{YYYY}', '{YY}'].includes(t)) ?? [];
     if (unknown.length) throw badRequest(`Nieznany znacznik we wzorcu: ${unknown[0]}`);
     const hasYear = p.includes('{YYYY}') || p.includes('{YY}');
     if (reset !== 'never' && !hasYear) throw badRequest('Seria z resetem musi mieć rok we wzorcu ({YYYY} albo {YY})');
     if (reset === 'month' && !p.includes('{MM}')) throw badRequest('Seria z resetem miesięcznym musi mieć {MM} we wzorcu');
     return p;
}

/**
 * @param pattern - Validated pattern.
 * @param sequence - Number in the series.
 * @param issueDate - "YYYY-MM-DD".
 * @returns The invoice number, e.g. "FV/7/12/2026".
 */
export function formatNumber(pattern: string, sequence: number, issueDate: string): string {
     const { year, month } = parts(issueDate);
     return pattern.replaceAll('{n}', String(sequence)).replaceAll('{MM}', month).replaceAll('{YYYY}', year).replaceAll('{YY}', year.slice(2));
}

/** Series fields numbering needs. */
interface SeriesState {
     pattern: string;
     reset_period: string;
     current_period: string | null;
     next_number: number;
}

/**
 * Works out the next number of a series without changing it.
 *
 * @param series - Series state.
 * @param issueDate - "YYYY-MM-DD".
 * @returns Sequence, period key and formatted number.
 * @throws 400 when the date falls in a period the series has already left.
 */
export function nextNumber(series: SeriesState, issueDate: string): { sequence: number; period: string; number: string } {
     const reset = series.reset_period as ResetPeriod;
     const period = periodKey(reset, issueDate);
     if (series.current_period && period < series.current_period) {
          throw badRequest(`Data wystawienia w zamkniętym okresie numeracji (${series.current_period})`);
     }
     const sequence = series.current_period === period ? series.next_number : 1;
     return { sequence, period, number: formatNumber(series.pattern, sequence, issueDate) };
}

/**
 * Takes the next number of a series. Call inside the issuing transaction: the
 * series row stays locked until it commits.
 *
 * @param tx - Transaction client.
 * @param seriesId - Series.
 * @param issueDate - "YYYY-MM-DD".
 * @returns The number and its sequence.
 */
export async function allocateNumber(tx: Tx, seriesId: string, issueDate: string): Promise<{ number: string; sequence: number }> {
     const rows = await tx.$queryRaw<SeriesState[]>`
          SELECT pattern, reset_period, current_period, next_number
          FROM invoice_series WHERE id = ${seriesId}::uuid FOR UPDATE`;
     const series = rows[0];
     if (!series) throw notFound('Numbering series not found');
     const next = nextNumber(series, issueDate);
     await tx.invoice_series.update({
          where: { id: seriesId },
          data: { next_number: next.sequence + 1, current_period: next.period, updated_at: new Date() },
     });
     return { number: next.number, sequence: next.sequence };
}

/** Lock waits under load: many parallel issues queue on one series row. */
export const NUMBERING_TX_OPTIONS = { maxWait: 15_000, timeout: 15_000 } as const;
