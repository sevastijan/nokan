/**
 * Parses subscribers pasted from a spreadsheet or a plain list. With a header
 * row, the "email" and "name" columns are used (Polish aliases accepted);
 * without one, each line's first cell holding "@" is the address and the next
 * other cell is the name.
 *
 * @module app/components/Newsletter/subscriberImport
 */

import type { NewsletterImportRow } from '@/app/types/newsletterTypes';

const EMAIL_HEADERS = ['email', 'e-mail', 'mail', 'adres'];
const NAME_HEADERS = ['name', 'imie', 'imię', 'imie i nazwisko', 'imię i nazwisko', 'nazwa', 'first_name'];

/** Result of parsing. */
export interface ParsedSubscribers {
     rows: NewsletterImportRow[];
     errors: string[];
}

/**
 * @param line - One line.
 * @returns Its cells, split on tab, semicolon or comma.
 */
function cells(line: string): string[] {
     const sep = line.includes('\t') ? '\t' : line.includes(';') ? ';' : ',';
     return line.split(sep).map((c) => c.trim().replace(/^"|"$/g, ''));
}

/**
 * @param text - Pasted text.
 * @returns Rows and blocking errors.
 */
export function parseSubscribers(text: string): ParsedSubscribers {
     const lines = text.split(/\r?\n/).filter((l) => l.trim());
     if (!lines.length) return { rows: [], errors: ['Wklej adresy'] };
     const header = cells(lines[0]).map((h) => h.toLowerCase());
     const hasHeader = !header.some((h) => h.includes('@'));
     if (hasHeader) {
          const emailAt = header.findIndex((h) => EMAIL_HEADERS.includes(h));
          if (emailAt < 0) return { rows: [], errors: ['Brak kolumny "email"'] };
          const nameAt = header.findIndex((h) => NAME_HEADERS.includes(h));
          const rows = lines.slice(1).map((line) => {
               const c = cells(line);
               return nameAt >= 0 && c[nameAt] ? { email: c[emailAt] ?? '', name: c[nameAt] } : { email: c[emailAt] ?? '' };
          });
          return { rows: rows.filter((r) => r.email), errors: [] };
     }
     const rows = lines.map((line) => {
          const c = cells(line).filter(Boolean);
          const email = c.find((x) => x.includes('@')) ?? '';
          const name = c.find((x) => !x.includes('@'));
          return name ? { email, name } : { email };
     });
     return { rows: rows.filter((r) => r.email), errors: [] };
}
