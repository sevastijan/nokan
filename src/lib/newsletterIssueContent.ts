/**
 * Fields a newsletter template lays out around the Markdown body, and the one
 * check of their values. Shared by the server (strict when saving, lenient
 * when rendering) and the issue editor (problems shown at the fields before
 * anything is sent), so both sides apply the same rules. Pure: no I/O.
 *
 * @module lib/newsletterIssueContent
 */

import type { NewsletterIssueContent, NewsletterIssueRow } from '@/app/types/newsletterTypes';

/** Limits of the fields. */
export const ISSUE_CONTENT_LIMITS = { heading: 200, kicker: 120, alt: 200, url: 500, rows: 12, title: 120, note: 200, aside: 40, closing: 5000, label: 60, name: 100, role: 150 } as const;

/** An https address that cannot break out of an attribute. */
const HTTPS_URL_RE = /^https:\/\/[^\s"'<>]+$/;

/**
 * @param value - Address typed by a user.
 * @returns The address when it is a well-formed https URL, otherwise null.
 */
function httpsUrl(value: unknown): string | null {
     if (typeof value !== 'string') return null;
     const url = value.trim();
     if (url.length > ISSUE_CONTENT_LIMITS.url || !HTTPS_URL_RE.test(url) || !URL.canParse(url)) return null;
     // "https://bank.pl@other-host" shows one site and opens another
     const parsed = new URL(url);
     return parsed.username || parsed.password ? null : url;
}

/**
 * @param value - Raw field.
 * @returns Trimmed text, or '' for anything that is not text.
 */
function text(value: unknown): string {
     return typeof value === 'string' ? value.trim() : '';
}

/**
 * @param value - Raw JSON value.
 * @returns The value when it is a plain object.
 */
function record(value: unknown): Record<string, unknown> | null {
     return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/**
 * Checks the fields of a layout. Used strictly when saving (any problem refuses
 * the save) and leniently when rendering (a field with a problem is left out),
 * so a row edited outside the app still cannot put markup or an unsafe address
 * into a mail.
 *
 * @param raw - Fields as sent by the client or stored in the database.
 * @returns Usable fields and the problems found, in Polish, for the editor.
 */
export function readIssueContent(raw: unknown): { content: NewsletterIssueContent; problems: string[] } {
     const content: NewsletterIssueContent = {};
     const problems: string[] = [];
     const src = record(raw);
     if (!src) return { content, problems };

     const short = (key: 'heading' | 'kicker' | 'closing', what: string) => {
          const value = text(src[key]);
          if (!value) return;
          if (value.length > ISSUE_CONTENT_LIMITS[key]) problems.push(`${what}: najwyżej ${ISSUE_CONTENT_LIMITS[key]} znaków`);
          else content[key] = value;
     };
     short('heading', 'Nagłówek');
     short('kicker', 'Nadtytuł');
     short('closing', 'Tekst po liście');

     const image = record(src.image);
     if (image && (text(image.url) || text(image.alt))) {
          const url = httpsUrl(image.url);
          const alt = text(image.alt);
          if (!url || !/\.(png|jpe?g)$/i.test(new URL(url).pathname)) problems.push('Zdjęcie: podaj adres https pliku PNG albo JPG');
          else if (!alt || alt.length > ISSUE_CONTENT_LIMITS.alt) problems.push(`Zdjęcie: dodaj opis (najwyżej ${ISSUE_CONTENT_LIMITS.alt} znaków)`);
          else content.image = { url, alt };
     }

     if (src.rows !== undefined && src.rows !== null) {
          const rows = Array.isArray(src.rows) ? src.rows.map(readRow) : null;
          if (!rows) problems.push('Lista: nieprawidłowy format');
          else if (rows.length > ISSUE_CONTENT_LIMITS.rows) problems.push(`Lista: najwyżej ${ISSUE_CONTENT_LIMITS.rows} wierszy`);
          else if (rows.includes(null)) problems.push(`Lista: każdy wiersz potrzebuje tytułu (najwyżej ${ISSUE_CONTENT_LIMITS.title} znaków)`);
          else if (rows.length) content.rows = rows as NewsletterIssueRow[];
     }

     const button = record(src.button);
     if (button && (text(button.label) || text(button.url))) {
          const url = httpsUrl(button.url);
          const label = text(button.label);
          if (!url) problems.push('Przycisk: link musi zaczynać się od https://');
          else if (!label || label.length > ISSUE_CONTENT_LIMITS.label) problems.push(`Przycisk: podaj tekst (najwyżej ${ISSUE_CONTENT_LIMITS.label} znaków)`);
          else content.button = { label, url };
     }

     const signature = record(src.signature);
     if (signature && text(signature.name)) {
          const name = text(signature.name);
          const role = text(signature.role);
          if (name.length > ISSUE_CONTENT_LIMITS.name || role.length > ISSUE_CONTENT_LIMITS.role) problems.push('Podpis jest za długi');
          else content.signature = role ? { name, role } : { name };
     }
     return { content, problems };
}

/**
 * @param raw - One row as sent or stored.
 * @returns The row, or null when it has no usable title or a field is too long.
 */
function readRow(raw: unknown): NewsletterIssueRow | null {
     const src = record(raw);
     const title = text(src?.title);
     const note = text(src?.note);
     const aside = text(src?.aside);
     if (!src || !title || title.length > ISSUE_CONTENT_LIMITS.title || note.length > ISSUE_CONTENT_LIMITS.note || aside.length > ISSUE_CONTENT_LIMITS.aside) return null;
     return { title, ...(note ? { note } : {}), ...(aside ? { aside } : {}), ...(src.alert === true ? { alert: true } : {}) };
}
