/**
 * Plain text of a Gmail message. A reply is content from outside: only its
 * text is kept, never its HTML, so nothing in it can run or restyle the app.
 *
 * @module server/outreach/drivers/gmailBody
 */

/** One MIME part as the Gmail API returns it (`format=full`). */
export interface GmailPart {
     mimeType?: string;
     filename?: string;
     headers?: Array<{ name: string; value: string }>;
     body?: { data?: string };
     parts?: GmailPart[];
}

/** Longest text kept for one message. */
export const MAX_BODY_CHARS = 20_000;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/**
 * @param part - MIME part.
 * @returns Its bytes decoded with the charset of its Content-Type (UTF-8 when unknown).
 */
function decodePart(part: GmailPart): string {
     const bytes = Buffer.from(part.body?.data ?? '', 'base64url');
     const type = part.headers?.find((h) => h.name.toLowerCase() === 'content-type')?.value ?? '';
     const charset = /charset="?([^";\s]+)/i.exec(type)?.[1] ?? 'utf-8';
     try {
          return new TextDecoder(charset).decode(bytes);
     } catch {
          return new TextDecoder('utf-8').decode(bytes);
     }
}

/**
 * Finds the first body part of a type, depth first; attachments are skipped.
 *
 * @param part - Part to search.
 * @param mimeType - Wanted type.
 * @returns The part, or null.
 */
function findPart(part: GmailPart | undefined, mimeType: string): GmailPart | null {
     if (!part) return null;
     if (part.mimeType?.toLowerCase() === mimeType && !part.filename && part.body?.data) return part;
     for (const child of part.parts ?? []) {
          const found = findPart(child, mimeType);
          if (found) return found;
     }
     return null;
}

/** Longest raw part that is parsed; the rest of an oversized message is cut before any pattern runs on it. */
export const MAX_RAW_CHARS = 200_000;

/**
 * Removes whole elements (tag, content, closing tag) in one pass over the
 * text. An element that is never closed takes the rest of the text with it.
 *
 * @param html - Markup.
 * @param tag - Element name, lower case.
 * @returns Markup without those elements.
 */
function dropElements(html: string, tag: string): string {
     const lower = html.toLowerCase();
     const open = `<${tag}`;
     const close = `</${tag}`;
     let out = '';
     let at = 0;
     for (;;) {
          const start = lower.indexOf(open, at);
          if (start === -1) return out + html.slice(at);
          // "<head" also starts "<header": the name must end here
          if (/[a-z0-9-]/.test(lower[start + open.length] ?? '')) {
               out += html.slice(at, start + open.length);
               at = start + open.length;
               continue;
          }
          out += html.slice(at, start);
          const end = lower.indexOf(close, start + open.length);
          if (end === -1) return out;
          const after = lower.indexOf('>', end);
          if (after === -1) return out;
          at = after + 1;
     }
}

/**
 * @param code - Number of a numeric entity.
 * @returns Its character, or null when the number is no printable code point.
 */
function entityChar(code: number): string | null {
     const valid = Number.isInteger(code) && code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff);
     return valid ? String.fromCodePoint(code) : null;
}

/**
 * Turns HTML into text: scripts and styles go, block ends become line breaks,
 * every tag is dropped and the common entities are decoded. Every step is
 * linear in the length of the input, whatever the markup looks like.
 *
 * @param html - Markup.
 * @returns Text without tags.
 */
export function htmlToText(html: string): string {
     return ['script', 'style', 'head']
          .reduce(dropElements, html.slice(0, MAX_RAW_CHARS))
          .replace(/<br\s*\/?>/gi, '\n')
          .replace(/<\/(p|div|tr|li|h[1-6]|blockquote)\s*>/gi, '\n')
          .replace(/<[^<>]*>/g, '')
          .replace(/&#(\d{1,8});/g, (whole, code: string) => entityChar(Number(code)) ?? whole)
          .replace(/&([a-z]{1,10});/gi, (whole, name: string) => ENTITIES[name.toLowerCase()] ?? whole);
}

/**
 * Cuts spaces and tabs off the end of a line by walking back from its end,
 * so a long run of spaces costs one pass.
 *
 * @param line - One line.
 * @returns The line without trailing blanks.
 */
function trimLineEnd(line: string): string {
     let end = line.length;
     while (end > 0 && (line[end - 1] === ' ' || line[end - 1] === '\t')) end -= 1;
     return end === line.length ? line : line.slice(0, end);
}

/**
 * Tidies text for storage: no NUL characters (the database refuses them), one
 * kind of line break, no trailing spaces, at most one empty line in a row,
 * and a length limit.
 *
 * @param text - Raw text.
 * @returns Clean text.
 */
export function tidyText(text: string): string {
     return text
          .slice(0, MAX_RAW_CHARS)
          .replace(/\u0000/g, '')
          .split(/\r\n?|\n/)
          .map(trimLineEnd)
          .join('\n')
          .replace(/\n{3,}/g, '\n\n')
          .trim()
          .slice(0, MAX_BODY_CHARS);
}

/**
 * Text of a message: its text/plain part, or its HTML part without the markup.
 *
 * @param payload - Top MIME part of the message.
 * @returns The text, or null when the message has no readable body.
 */
export function gmailText(payload: GmailPart | undefined): string | null {
     try {
          return readText(payload);
     } catch {
          // A message nobody can parse must not stop the mailbox: the caller falls back to the snippet
          return null;
     }
}

/**
 * @param payload - Top MIME part of the message.
 * @returns Its text, or null.
 */
function readText(payload: GmailPart | undefined): string | null {
     const plain = findPart(payload, 'text/plain');
     if (plain) return tidyText(decodePart(plain)) || null;
     const html = findPart(payload, 'text/html');
     if (html) return tidyText(htmlToText(decodePart(html))) || null;
     return null;
}
