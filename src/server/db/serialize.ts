import { MODEL_META } from './meta.generated';

/**
 * Plain JSON value as the API sends it.
 */
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

/**
 * Formats a Date as the "YYYY-MM-DD" a SQL `date` column holds.
 *
 * @param value - Date at UTC midnight, as Prisma returns `date` columns.
 * @returns The calendar date.
 */
function toDateOnly(value: Date): string {
     return value.toISOString().slice(0, 10);
}

/**
 * Converts a value of unknown model to JSON: Dates become ISO strings,
 * Decimals and BigInts become numbers.
 *
 * @param value - Any value.
 * @returns The JSON form.
 */
function plain(value: unknown): unknown {
     if (value === null || value === undefined) return value ?? null;
     if (value instanceof Date) return value.toISOString();
     if (typeof value === 'bigint') return Number(value);
     if (Array.isArray(value)) return value.map(plain);
     if (typeof value === 'object') {
          if (isDecimal(value)) return Number(value.toString());
          const out: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(value)) out[k] = plain(v);
          return out;
     }
     return value;
}

/**
 * @param value - Any object.
 * @returns Whether it is a Prisma Decimal.
 */
function isDecimal(value: object): value is { toString(): string } {
     return typeof (value as { toFixed?: unknown }).toFixed === 'function' && typeof (value as { d?: unknown }).d !== 'undefined';
}

/**
 * Serializes a Prisma result the way PostgREST did, so the API keeps its shape:
 * `date` columns as "YYYY-MM-DD", `numeric` and `bigint` as numbers,
 * timestamps as ISO strings. Relations are followed with the schema metadata,
 * and keys the caller renamed (aliases) fall back to the generic conversion.
 *
 * @param model - Prisma model name of the value (e.g. "tasks").
 * @param value - A row, a list of rows or null.
 * @returns The JSON value.
 */
export function serialize<T = unknown>(model: string, value: unknown): T {
     return serializeModel(model, value) as T;
}

/**
 * @param model - Model name.
 * @param value - Row(s).
 * @returns JSON value.
 */
function serializeModel(model: string, value: unknown): unknown {
     if (value === null || value === undefined) return null;
     if (Array.isArray(value)) return value.map((v) => serializeModel(model, v));
     if (typeof value !== 'object' || value instanceof Date) return plain(value);

     const meta = MODEL_META[model];
     if (!meta) return plain(value);

     const out: Record<string, unknown> = {};
     for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
          if (v instanceof Date && meta.dates.includes(key)) out[key] = toDateOnly(v);
          else if (meta.relations[key]) out[key] = serializeModel(meta.relations[key], v);
          else out[key] = plain(v);
     }
     return out;
}

/**
 * Parses an API date ("YYYY-MM-DD" or an ISO timestamp) for a `date` column.
 *
 * @param value - Date string, null or undefined.
 * @returns Date at UTC midnight, null, or undefined when not given.
 */
export function dateOnly(value: string | null | undefined): Date | null | undefined {
     if (value === undefined) return undefined;
     if (value === null || value === '') return null;
     return new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
}
