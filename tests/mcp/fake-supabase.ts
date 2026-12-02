/**
 * Minimal in-memory stand-in for the Supabase query builder, covering the
 * calls made by `NokanRepository`. Test-only.
 *
 * @module tests/mcp/fake-supabase
 */

type Row = Record<string, unknown>;
type Pred = (row: Row) => boolean;

/** Chainable query over one table. */
class Query implements PromiseLike<{ data: unknown; error: null }> {
     private preds: Pred[] = [];
     private sortKey: string | null = null;
     private ascending = true;
     private max: number | null = null;
     private mode: 'select' | 'insert' | 'update' = 'select';
     private payload: Row | Row[] | null = null;
     private singleMode: 'one' | 'maybe' | null = null;

     /**
      * @param db - Table store
      * @param table - Table name
      */
     constructor(
          private readonly db: FakeSupabase,
          private readonly table: string
     ) {}

     select() {
          return this;
     }
     insert(payload: Row | Row[]) {
          this.mode = 'insert';
          this.payload = payload;
          return this;
     }
     update(payload: Row) {
          this.mode = 'update';
          this.payload = payload;
          return this;
     }
     eq(col: string, v: unknown) {
          this.preds.push((r) => r[col] === v);
          return this;
     }
     in(col: string, vs: unknown[]) {
          this.preds.push((r) => vs.includes(r[col]));
          return this;
     }
     is(col: string, v: unknown) {
          this.preds.push((r) => (r[col] ?? null) === v);
          return this;
     }
     gt(col: string, v: string) {
          this.preds.push((r) => String(r[col]) > v);
          return this;
     }
     ilike(col: string, pattern: string) {
          const needle = pattern.replace(/^%|%$/g, '').replace(/\\(.)/g, '$1').toLowerCase();
          this.preds.push((r) => String(r[col] ?? '').toLowerCase().includes(needle));
          return this;
     }
     order(col: string, opts?: { ascending?: boolean }) {
          this.sortKey = col;
          this.ascending = opts?.ascending ?? true;
          return this;
     }
     limit(n: number) {
          this.max = n;
          return this;
     }
     maybeSingle() {
          this.singleMode = 'maybe';
          return this;
     }
     single() {
          this.singleMode = 'one';
          return this;
     }

     /** Executes the query. */
     private run(): { data: unknown; error: null } {
          const rows = this.db.tables[this.table] ?? (this.db.tables[this.table] = []);
          let result: Row[];
          if (this.mode === 'insert') {
               const items = (Array.isArray(this.payload) ? this.payload : [this.payload!]).map((p) => ({ id: `00000000-0000-4000-8000-${String(++this.db.seq).padStart(12, '0')}`, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', ...p }));
               rows.push(...items);
               result = items;
          } else {
               result = rows.filter((r) => this.preds.every((p) => p(r)));
               if (this.mode === 'update') for (const r of result) Object.assign(r, this.payload);
          }
          if (this.sortKey) {
               const k = this.sortKey;
               result = [...result].sort((a, b) => (a[k]! > b[k]! ? 1 : a[k]! < b[k]! ? -1 : 0) * (this.ascending ? 1 : -1));
          }
          if (this.max !== null) result = result.slice(0, this.max);
          if (this.singleMode) return { data: result[0] ?? null, error: null };
          return { data: result, error: null };
     }

     then<A, B>(ok?: (v: { data: unknown; error: null }) => A | PromiseLike<A>, fail?: (e: unknown) => B | PromiseLike<B>) {
          return Promise.resolve(this.run()).then(ok, fail);
     }
}

/** In-memory database. */
export class FakeSupabase {
     seq = 0;

     /**
      * @param tables - Initial rows per table
      */
     constructor(public tables: Record<string, Row[]>) {}

     from(table: string) {
          return new Query(this, table);
     }
}
