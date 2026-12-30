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

/**
 * Turns HTML into text: scripts and styles go, block ends become line breaks,
 * every tag is dropped and the common entities are decoded.
 *
 * @param html - Markup.
 * @returns Text without tags.
 */
export function htmlToText(html: string): string {
     return html
          .replace(/<(script|style|head)\b[\s\S]*?<\/\1\s*>/gi, '')
          .replace(/<br\s*\/?>/gi, '\n')
          .replace(/<\/(p|div|tr|li|h[1-6]|blockquote)\s*>/gi, '\n')
          .replace(/<[^>]*>/g, '')
          .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
          .replace(/&([a-z]+);/gi, (whole, name: string) => ENTITIES[name.toLowerCase()] ?? whole);
}

/**
 * Tidies text for storage: one kind of line break, no trailing spaces, at
 * most one empty line in a row, and a length limit.
 *
 * @param text - Raw text.
 * @returns Clean text.
 */
export function tidyText(text: string): string {
     return text
          .replace(/\r\n?/g, '\n')
          .replace(/[ \t]+\n/g, '\n')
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
     const plain = findPart(payload, 'text/plain');
     if (plain) return tidyText(decodePart(plain)) || null;
     const html = findPart(payload, 'text/html');
     if (html) return tidyText(htmlToText(decodePart(html))) || null;
     return null;
}
