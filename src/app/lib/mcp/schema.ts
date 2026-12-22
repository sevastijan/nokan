/**
 * Minimal, dependency-free argument schemas for MCP tools. One declaration
 * yields both the JSON Schema published in `tools/list` and a validator that
 * parses untrusted arguments into typed values.
 *
 * @module lib/mcp/schema
 */

/** JSON Schema fragment of one property. */
export type JsonSchema = Record<string, unknown>;

/** A field: its JSON Schema and a parser for raw values. */
export interface Field<T> {
     /** JSON Schema of the property. */
     readonly schema: JsonSchema;
     /** Whether the property may be omitted. */
     readonly optional: boolean;
     /**
      * Parses a raw value.
      *
      * @param value - Untrusted value (never undefined; omission is handled by the shape)
      * @returns Parsed value or an error message
      */
     parse(value: unknown): { ok: true; value: T } | { ok: false; error: string };
}

/** Object shape: property name to field. */
export type Shape = Record<string, Field<unknown>>;

/** Parsed type of a field. */
type FieldValue<F> = F extends Field<infer T> ? T : never;

/** Keys of optional fields in a shape. */
type OptionalKeys<S extends Shape> = { [K in keyof S]: S[K]['optional'] extends true ? K : never }[keyof S];

/** Keys of required fields in a shape. */
type RequiredKeys<S extends Shape> = Exclude<keyof S, OptionalKeys<S>>;

/** Parsed arguments of a shape. */
export type Infer<S extends Shape> = { [K in RequiredKeys<S>]: FieldValue<S[K]> } & { [K in OptionalKeys<S>]?: FieldValue<S[K]> };

/** Thrown by `parseArgs` with every problem found. */
export class ArgumentsError extends Error {
     /**
      * @param issues - One message per invalid property
      */
     constructor(public readonly issues: string[]) {
          super(`Nieprawidłowe argumenty: ${issues.join('; ')}`);
          this.name = 'ArgumentsError';
     }
}

/** Field with `optional` widened to a literal type. */
type Optionalize<F> = F extends Field<infer T> ? Field<T> & { readonly optional: true } : never;

/**
 * Builds a field.
 *
 * @param schema - JSON Schema of the property
 * @param parse - Raw value parser
 * @returns Required field
 */
function field<T>(schema: JsonSchema, parse: Field<T>['parse']): Field<T> & { readonly optional: false } {
     return { schema, optional: false, parse };
}

/**
 * Makes a field optional (it may be omitted).
 *
 * @param f - Required field
 * @returns Optional field
 * @example optional(str({ max: 200 }))
 */
export function optional<F extends Field<unknown>>(f: F): Optionalize<F> {
     return { ...f, optional: true } as unknown as Optionalize<F>;
}

/**
 * Makes a field nullable: `null` is accepted and means "clear the value".
 *
 * @param f - Field
 * @returns Field that also accepts null
 */
export function nullable<T>(f: Field<T>): Field<T | null> & { readonly optional: false } {
     return field<T | null>({ ...f.schema, type: [f.schema.type, 'null'].flat() }, (value) => (value === null ? { ok: true, value: null } : f.parse(value)));
}

/**
 * Adds a description to a field.
 *
 * @param f - Field
 * @param description - Text shown to the model
 * @returns Same field with the description in its schema
 */
export function describe<F extends Field<unknown>>(f: F, description: string): F {
     return { ...f, schema: { ...f.schema, description } };
}

/**
 * Trimmed string field.
 *
 * @param opts - Length bounds
 * @returns Field
 */
export function str(opts: { min?: number; max?: number } = {}) {
     const min = opts.min ?? 1;
     const max = opts.max ?? 10_000;
     return field<string>({ type: 'string', minLength: min, maxLength: max }, (value) => {
          if (typeof value !== 'string') return { ok: false, error: 'oczekiwano tekstu' };
          const trimmed = value.trim();
          if (trimmed.length < min) return { ok: false, error: min === 1 ? 'nie może być puste' : `minimum ${min} znaków` };
          if (trimmed.length > max) return { ok: false, error: `maksimum ${max} znaków` };
          return { ok: true, value: trimmed };
     });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * UUID field.
 *
 * @returns Field
 */
export function uuid() {
     return field<string>({ type: 'string', format: 'uuid' }, (value) =>
          typeof value === 'string' && UUID_RE.test(value) ? { ok: true, value: value.toLowerCase() } : { ok: false, error: 'oczekiwano UUID' }
     );
}

/** Task key such as `NG-12` (board key, dash, task number). */
const TASK_KEY_RE = /^[A-Z][A-Z0-9]{1,4}-[1-9][0-9]{0,8}$/i;

/**
 * Task reference: a task UUID or a task key such as `NG-12`.
 * UUIDs are lower-cased, keys upper-cased.
 *
 * @returns Field
 */
export function taskRef() {
     return field<string>({ type: 'string', description: 'UUID zadania albo jego klucz, np. NG-12.' }, (value) => {
          if (typeof value !== 'string') return { ok: false, error: 'oczekiwano UUID albo klucza zadania' };
          const trimmed = value.trim();
          if (UUID_RE.test(trimmed)) return { ok: true, value: trimmed.toLowerCase() };
          if (TASK_KEY_RE.test(trimmed)) return { ok: true, value: trimmed.toUpperCase() };
          return { ok: false, error: 'oczekiwano UUID albo klucza zadania (np. NG-12)' };
     });
}

/** Prefix of a documentation comment reference accepted where a task is expected. */
export const DOC_COMMENT_PREFIX = 'doc-comment:';

/**
 * Task reference (UUID or key) or a documentation comment reference
 * `doc-comment:<uuid>`. Lets agents whose tool list predates the comment tools
 * answer a comment with add_comment.
 *
 * @returns Field (documentation references are returned as `doc-comment:<lower-case uuid>`)
 */
export function taskOrDocCommentRef() {
     const task = taskRef();
     return field<string>({ type: 'string', description: 'UUID zadania albo jego klucz, np. NG-12. Odpowiedź na komentarz w dokumentacji: doc-comment:<id komentarza>.' }, (value) => {
          if (typeof value === 'string' && value.trim().toLowerCase().startsWith(DOC_COMMENT_PREFIX)) {
               const id = value.trim().slice(DOC_COMMENT_PREFIX.length).trim();
               return UUID_RE.test(id) ? { ok: true, value: DOC_COMMENT_PREFIX + id.toLowerCase() } : { ok: false, error: 'po doc-comment: podaj UUID komentarza' };
          }
          return task.parse(value);
     });
}

/**
 * Number field.
 *
 * @param opts - Bounds and integer flag
 * @returns Field
 */
export function num(opts: { min?: number; max?: number; int?: boolean } = {}) {
     return field<number>({ type: opts.int ? 'integer' : 'number', minimum: opts.min, maximum: opts.max }, (value) => {
          if (typeof value !== 'number' || !Number.isFinite(value)) return { ok: false, error: 'oczekiwano liczby' };
          if (opts.int && !Number.isInteger(value)) return { ok: false, error: 'oczekiwano liczby całkowitej' };
          if (opts.min !== undefined && value < opts.min) return { ok: false, error: `minimum ${opts.min}` };
          if (opts.max !== undefined && value > opts.max) return { ok: false, error: `maksimum ${opts.max}` };
          return { ok: true, value };
     });
}

/**
 * Boolean field.
 *
 * @returns Field
 */
export function bool() {
     return field<boolean>({ type: 'boolean' }, (value) => (typeof value === 'boolean' ? { ok: true, value } : { ok: false, error: 'oczekiwano true/false' }));
}

/**
 * Enum field.
 *
 * @param values - Allowed values
 * @returns Field
 * @example oneOf(['sales', 'marketing', 'tech'] as const)
 */
export function oneOf<const V extends readonly string[]>(values: V) {
     return field<V[number]>({ type: 'string', enum: [...values] }, (value) =>
          typeof value === 'string' && values.includes(value) ? { ok: true, value: value as V[number] } : { ok: false, error: `dozwolone: ${values.join(', ')}` }
     );
}

/**
 * Calendar date field (YYYY-MM-DD).
 *
 * @returns Field
 */
export function date() {
     return field<string>({ type: 'string', format: 'date' }, (value) => {
          if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
               return { ok: false, error: 'oczekiwano daty RRRR-MM-DD' };
          }
          return { ok: true, value };
     });
}

/**
 * Point in time (ISO 8601 with time zone, e.g. 2026-12-04T10:00:00Z).
 *
 * @returns Field holding the normalised ISO string
 */
export function dateTime() {
     return field<string>({ type: 'string', format: 'date-time' }, (value) => {
          if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(value) || Number.isNaN(Date.parse(value))) {
               return { ok: false, error: 'oczekiwano czasu ISO 8601 ze strefą, np. 2026-12-04T10:00:00Z' };
          }
          return { ok: true, value: new Date(value).toISOString() };
     });
}

/**
 * List field: every item is parsed with `item`; problems name the item's index.
 *
 * @param item - Field of one item
 * @param opts - Longest list accepted
 * @returns Field
 * @example list(str({ max: 50 }), { max: 10 })
 */
export function list<T>(item: Field<T>, opts: { max?: number } = {}) {
     const max = opts.max ?? 100;
     return field<T[]>({ type: 'array', maxItems: max, items: cleanSchema(item.schema) }, (value) => {
          if (!Array.isArray(value)) return { ok: false, error: 'oczekiwano listy' };
          if (value.length > max) return { ok: false, error: `maksimum ${max} elementów` };
          const out: T[] = [];
          const errors: string[] = [];
          value.forEach((raw, i) => {
               const parsed = item.parse(raw);
               if (parsed.ok) out.push(parsed.value);
               else errors.push(...parsed.error.split('; ').map((e) => `[${i}]${e.startsWith('.') || e.startsWith('[') ? '' : ': '}${e}`));
          });
          return errors.length ? { ok: false, error: errors.join('; ') } : { ok: true, value: out };
     });
}

/**
 * Nested object field with its own shape; unknown properties are refused, as
 * at the top level.
 *
 * @param shape - Shape of the object
 * @returns Field
 * @example obj({ email: str(), phone: optional(str()) })
 */
export function obj<S extends Shape>(shape: S) {
     return field<Infer<S>>(toJsonSchema(shape), (value) => {
          if (!value || typeof value !== 'object' || Array.isArray(value)) return { ok: false, error: 'oczekiwano obiektu' };
          try {
               return { ok: true, value: parseArgs(shape, value) };
          } catch (err) {
               if (err instanceof ArgumentsError) return { ok: false, error: err.issues.map((issue) => `.${issue}`).join('; ') };
               throw err;
          }
     });
}

/**
 * Drops undefined keywords from a schema fragment.
 *
 * @param schema - Schema of one property
 * @returns Schema with defined keywords only
 */
function cleanSchema(schema: JsonSchema): JsonSchema {
     return Object.fromEntries(Object.entries(schema).filter(([, v]) => v !== undefined));
}

/**
 * JSON Schema of an object shape, as published in `tools/list`.
 *
 * @param shape - Object shape
 * @returns JSON Schema of type object
 */
export function toJsonSchema(shape: Shape): JsonSchema {
     const properties: Record<string, JsonSchema> = {};
     const required: string[] = [];
     for (const [key, f] of Object.entries(shape)) {
          properties[key] = cleanSchema(f.schema);
          if (!f.optional) required.push(key);
     }
     return { type: 'object', properties, ...(required.length ? { required } : {}), additionalProperties: false };
}

/**
 * Validates raw tool arguments against a shape.
 *
 * @param shape - Object shape
 * @param raw - Untrusted arguments
 * @returns Parsed arguments
 * @throws ArgumentsError listing every invalid or unknown property
 */
export function parseArgs<S extends Shape>(shape: S, raw: unknown): Infer<S> {
     const input = raw ?? {};
     if (typeof input !== 'object' || Array.isArray(input)) throw new ArgumentsError(['(argumenty): oczekiwano obiektu']);
     const issues: string[] = [];
     const out: Record<string, unknown> = {};
     for (const key of Object.keys(input)) {
          if (!(key in shape)) issues.push(`${key}: nieznane pole`);
     }
     for (const [key, f] of Object.entries(shape)) {
          const value = (input as Record<string, unknown>)[key];
          if (value === undefined) {
               if (!f.optional) issues.push(`${key}: pole wymagane`);
               continue;
          }
          const parsed = f.parse(value);
          if (parsed.ok) out[key] = parsed.value;
          else issues.push(...parsed.error.split('; ').map((e) => `${key}${e.startsWith('.') || e.startsWith('[') ? '' : ': '}${e}`));
     }
     if (issues.length) throw new ArgumentsError(issues);
     return out as Infer<S>;
}
