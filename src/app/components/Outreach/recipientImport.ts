/**
 * Parses a recipient list pasted from a spreadsheet (tab, semicolon or comma
 * separated, header row first). Known columns map to contact fields; every other
 * column becomes a per-recipient variable for `{{name}}` placeholders.
 *
 * @module app/components/Outreach/recipientImport
 */

import type { OutreachImportRow } from '@/app/types/outreachTypes';

/** Header aliases (lower case, Polish and English) of the known columns. */
const ALIASES: Record<'company' | 'first_name' | 'last_name' | 'email', string[]> = {
     company: ['company', 'firma', 'sala', 'nazwa'],
     first_name: ['first_name', 'imie', 'imię', 'firstname'],
     last_name: ['last_name', 'nazwisko', 'lastname'],
     email: ['email', 'e-mail', 'mail', 'adres'],
};

/** Result of parsing. */
export interface ParsedRecipients {
     rows: OutreachImportRow[];
     /** Variable names taken from extra columns. */
     variables: string[];
     /** Problems that stop the import (e.g. no e-mail column). */
     errors: string[];
}

/**
 * @param header - Header line.
 * @returns The separator used in the paste.
 */
function detectSeparator(header: string): string {
     if (header.includes('\t')) return '\t';
     if (header.includes(';')) return ';';
     return ',';
}

/**
 * @param name - Header cell.
 * @returns Safe variable name (letters, digits, underscore).
 */
function toVariableName(name: string): string {
     return name
          .trim()
          .toLowerCase()
          .normalize('NFD')
          .replace(/[̀-ͯ]/g, '')
          .replace(/ł/g, 'l')
          .replace(/[^a-z0-9_]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .replace(/^(\d)/, '_$1')
          .slice(0, 40);
}

/**
 * Parses pasted text.
 *
 * @param text - Pasted list with a header row.
 * @returns Rows, variable names and errors.
 */
export function parseRecipients(text: string): ParsedRecipients {
     const lines = text.split(/\r?\n/).filter((l) => l.trim());
     if (lines.length < 2) return { rows: [], variables: [], errors: ['Wklej nagłówek i co najmniej jeden wiersz'] };
     const sep = detectSeparator(lines[0]);
     const header = lines[0].split(sep).map((h) => h.trim());
     const known = new Map<number, keyof typeof ALIASES>();
     const extra = new Map<number, string>();
     header.forEach((h, i) => {
          const field = (Object.keys(ALIASES) as Array<keyof typeof ALIASES>).find((k) => ALIASES[k].includes(h.toLowerCase()));
          if (field && ![...known.values()].includes(field)) known.set(i, field);
          else if (toVariableName(h)) extra.set(i, toVariableName(h));
     });
     if (![...known.values()].includes('email')) return { rows: [], variables: [], errors: ['Brak kolumny "email"'] };
     const rows = lines.slice(1).map((line) => {
          const cells = line.split(sep).map((c) => c.trim());
          const row: OutreachImportRow = { company: '', email: '' };
          const variables: Record<string, string> = {};
          cells.forEach((cell, i) => {
               const field = known.get(i);
               if (field) row[field] = cell;
               else if (extra.has(i) && cell) variables[extra.get(i)!] = cell;
          });
          if (Object.keys(variables).length) row.variables = variables;
          return row;
     });
     return { rows, variables: [...new Set(extra.values())], errors: [] };
}
