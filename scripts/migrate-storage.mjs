#!/usr/bin/env node
/**
 * One-off cutover script: copies every file from Supabase Storage to the local
 * file storage (STORAGE_DIR/<bucket>/<path>) and rewrites public Supabase file
 * URLs stored in the database to the app's own `/api/files/<bucket>/<path>`.
 *
 * Usage:
 *   SUPABASE_URL=https://api.supabase.example \
 *   SUPABASE_SERVICE_KEY=... \
 *   STORAGE_DIR=/srv/nokan-storage \
 *   DATABASE_URL=postgresql://... \
 *   node scripts/migrate-storage.mjs [--files-only | --urls-only] [--dry-run]
 *
 * Safe to run more than once: existing files with the same size are skipped,
 * and URL rewriting only touches values that still contain the Supabase URL.
 *
 * @module scripts/migrate-storage
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';

/** Buckets used by Nokan (see src/server/storage/storage.ts). */
const BUCKETS = ['avatars', 'task-images', 'wiki-images', 'attachments', 'chat-attachments'];
const PAGE = 1000;

const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const doFiles = !args.has('--urls-only');
const doUrls = !args.has('--files-only');

/**
 * Reads a required environment variable.
 *
 * @param {string} name - Variable name
 * @returns {string} Value
 */
function env(name) {
     const value = process.env[name];
     if (!value) {
          console.error(`Missing ${name}`);
          process.exit(1);
     }
     return value;
}

/**
 * Calls the Supabase Storage API with the service key.
 *
 * @param {string} base - Supabase URL
 * @param {string} key - Service role key
 * @param {string} route - Path under /storage/v1
 * @param {RequestInit} [init] - Fetch options
 * @returns {Promise<Response>} Response (throws when not ok)
 */
async function storageApi(base, key, route, init = {}) {
     const res = await fetch(`${base}/storage/v1${route}`, {
          ...init,
          headers: { Authorization: `Bearer ${key}`, apikey: key, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
     });
     if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${route}: ${res.status} ${await res.text()}`);
     return res;
}

/**
 * Lists every object of a bucket, walking folders recursively.
 *
 * @param {string} base - Supabase URL
 * @param {string} key - Service role key
 * @param {string} bucket - Bucket
 * @param {string} [prefix] - Folder to list
 * @returns {Promise<Array<{ path: string, size: number }>>} Objects
 */
async function listAll(base, key, bucket, prefix = '') {
     const out = [];
     for (let offset = 0; ; offset += PAGE) {
          const res = await storageApi(base, key, `/object/list/${bucket}`, {
               method: 'POST',
               body: JSON.stringify({ prefix, limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } }),
          });
          const entries = await res.json();
          for (const entry of entries) {
               const full = prefix ? `${prefix}/${entry.name}` : entry.name;
               // Folders have no id
               if (entry.id === null) out.push(...(await listAll(base, key, bucket, full)));
               else out.push({ path: full, size: entry.metadata?.size ?? -1 });
          }
          if (entries.length < PAGE) return out;
     }
}

/**
 * Copies all buckets to STORAGE_DIR.
 */
async function copyFiles() {
     const base = env('SUPABASE_URL').replace(/\/$/, '');
     const key = env('SUPABASE_SERVICE_KEY');
     const root = path.resolve(env('STORAGE_DIR'));
     let copied = 0;
     let skipped = 0;
     /** Objects listed in Supabase whose download failed (e.g. metadata row without a file on disk). */
     const failed = [];
     for (const bucket of BUCKETS) {
          const objects = await listAll(base, key, bucket).catch((err) => {
               console.warn(`[${bucket}] cannot list: ${err.message}`);
               return [];
          });
          console.log(`[${bucket}] ${objects.length} files`);
          for (const obj of objects) {
               const target = path.join(root, bucket, obj.path);
               if (!target.startsWith(path.join(root, bucket) + path.sep)) {
                    console.warn(`[${bucket}] unsafe path skipped: ${obj.path}`);
                    continue;
               }
               const existing = await fs.stat(target).catch(() => null);
               if (existing && (obj.size < 0 || existing.size === obj.size)) {
                    skipped++;
                    continue;
               }
               if (dryRun) {
                    copied++;
                    continue;
               }
               const encoded = obj.path.split('/').map(encodeURIComponent).join('/');
               try {
                    const res = await storageApi(base, key, `/object/authenticated/${bucket}/${encoded}`, { headers: { 'Content-Type': '' } });
                    const body = Buffer.from(await res.arrayBuffer());
                    await fs.mkdir(path.dirname(target), { recursive: true });
                    await fs.writeFile(target, body);
                    copied++;
               } catch (err) {
                    // Keep going: one broken object must not block the cutover; failures are listed below
                    failed.push(`${bucket}/${obj.path}`);
                    console.warn(`[${bucket}] failed: ${obj.path}: ${err.message.slice(0, 200)}`);
               }
          }
     }
     console.log(`Files: ${copied} ${dryRun ? 'to copy' : 'copied'}, ${skipped} already there, ${failed.length} failed`);
     if (failed.length) console.log(`Failed objects:\n${failed.join('\n')}`);
}

/**
 * Rewrites public Supabase file URLs in every text, varchar and jsonb column
 * of the public schema.
 */
async function rewriteUrls() {
     const base = env('SUPABASE_URL').replace(/\/$/, '');
     const from = `${base}/storage/v1/object/public/`;
     const to = '/api/files/';
     const client = new pg.Client({ connectionString: env('DATABASE_URL') });
     await client.connect();
     try {
          const { rows: columns } = await client.query(`
               SELECT c.table_name, c.column_name, c.data_type
               FROM information_schema.columns c
               JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
               WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
                 AND c.data_type IN ('text', 'character varying', 'jsonb', 'json')
                 AND c.table_name <> '_prisma_migrations'`);
          let total = 0;
          await client.query('BEGIN');
          for (const { table_name: table, column_name: column, data_type: type } of columns) {
               const ident = `${table}.${column}`;
               const col = `"${column.replace(/"/g, '""')}"`;
               const tbl = `"${table.replace(/"/g, '""')}"`;
               const asText = type === 'jsonb' || type === 'json' ? `${col}::text` : col;
               const back = type === 'jsonb' ? '::jsonb' : type === 'json' ? '::json' : '';
               const sql = dryRun
                    ? `SELECT count(*)::int AS n FROM ${tbl} WHERE ${asText} LIKE '%' || $1 || '%'`
                    : `UPDATE ${tbl} SET ${col} = replace(${asText}, $1, $2)${back} WHERE ${asText} LIKE '%' || $1 || '%'`;
               const res = await client.query(sql, dryRun ? [from] : [from, to]);
               const n = dryRun ? res.rows[0].n : res.rowCount;
               if (n > 0) console.log(`${ident}: ${n} rows`);
               total += n;
          }
          await client.query(dryRun ? 'ROLLBACK' : 'COMMIT');
          console.log(`URLs: ${total} rows ${dryRun ? 'to rewrite' : 'rewritten'}`);
     } catch (err) {
          await client.query('ROLLBACK').catch(() => undefined);
          throw err;
     } finally {
          await client.end();
     }
}

if (doFiles) await copyFiles();
if (doUrls) await rewriteUrls();
