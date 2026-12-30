import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * Naming guard of the mailing feature (NG-108): the user sees "Mailing" and
 * "Kampania", never "Outreach" or "Sekwencja". Identifiers, routes, table and
 * file names keep the old words, so the scan looks at text only.
 */

const SRC = join(__dirname, '..', '..', 'src');
const EXTENSIONS = ['.ts', '.tsx', '.json'];
/** Generated code (Prisma client, database metadata) holds schema names and comments only. */
const SKIPPED = [/^generated\//, /^server\/db\/meta\.generated\.ts$/];

/** Polish word for "sequence" in any case and declension; code never uses it as a name. */
const SEQUENCE_WORD = /sekwencj/i;
/** "outreach" as a word of a sentence: after a space, bracket, quote or tag, not inside a name, path or key. */
const OUTREACH_WORD = /(?<=[ (>"'`])outreach(?=[ ):,.<"'`!?])/i;
/** Lines that are documentation, imports or server log prefixes, not user copy. */
const IGNORED_LINE = /^\s*(\*|\/\*\*|\/\/|import\s)|from '[^']*';?\s*$|console\.(error|info|warn)\(/;
/** Storage keys such as 'outreach.google_client_id'. */
const STORAGE_KEY = /'outreach\.[a-z_]+'/;

/**
 * Lists source files under a directory, recursively.
 *
 * @param dir - Absolute directory path.
 * @returns Absolute paths of files with a scanned extension.
 */
function listFiles(dir: string): string[] {
     return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
          const path = join(dir, entry.name);
          if (entry.isDirectory()) return listFiles(path);
          return EXTENSIONS.some((ext) => entry.name.endsWith(ext)) ? [path] : [];
     });
}

/**
 * Finds lines of user-facing text that match a pattern.
 *
 * @param pattern - Word to look for.
 * @returns Hits as `file:line: text`.
 */
function findCopy(pattern: RegExp): string[] {
     return listFiles(SRC).flatMap((file) => {
          const name = relative(SRC, file);
          if (SKIPPED.some((skip) => skip.test(name))) return [];
          return readFileSync(file, 'utf8')
               .split('\n')
               .map((line, i) => ({ line, at: `${name}:${i + 1}: ${line.trim().slice(0, 140)}` }))
               .filter(({ line }) => pattern.test(line) && !IGNORED_LINE.test(line) && !STORAGE_KEY.test(line))
               .map(({ at }) => at);
     });
}

test('no user-facing text says "Sekwencja" in any form', () => {
     assert.deepEqual(findCopy(SEQUENCE_WORD), []);
});

test('no user-facing text says "Outreach"', () => {
     assert.deepEqual(findCopy(OUTREACH_WORD), []);
});
