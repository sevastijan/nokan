/**
 * Builds plain-text RFC 5322 messages for outreach: UTF-8 body in base64,
 * encoded-word headers, threading headers for follow-ups and the one-click
 * unsubscribe headers (RFC 2369 / RFC 8058). Plain text on purpose: better
 * deliverability, no tracking pixel.
 *
 * @module server/outreach/mime
 */

import { randomBytes } from 'node:crypto';

/** An e-mail to send. */
export interface OutgoingEmail {
     from: { email: string; name?: string | null };
     to: { email: string; name?: string | null };
     subject: string;
     /** Plain-text body (signature and footer already included). */
     text: string;
     /** Message-ID of the message this one answers (follow-up in the same thread). */
     inReplyTo?: string | null;
     /** References chain for the thread. */
     references?: string[];
     /** https URL of the one-click unsubscribe endpoint. */
     unsubscribeUrl?: string | null;
     /** Optional mailto: for unsubscribe. */
     unsubscribeMailto?: string | null;
     /** Provider thread to put the message in (Gmail threadId), for follow-ups. */
     threadId?: string | null;
}

/**
 * Encodes a header value as RFC 2047 when it has non-ASCII characters.
 *
 * @param value - Header text.
 * @returns ASCII-safe value.
 */
export function encodeHeader(value: string): string {
     if (/^[\x20-\x7e]*$/.test(value)) return value;
     return `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;
}

/**
 * Formats an address with an optional display name.
 *
 * @param addr - Address and name.
 * @returns E.g. `"Seb" <seb@heywesele.pl>` or the bare address.
 */
export function formatAddress(addr: { email: string; name?: string | null }): string {
     assertHeaderSafe(addr.email);
     if (!addr.name) return addr.email;
     assertHeaderSafe(addr.name);
     const name = encodeHeader(addr.name);
     return `${name === addr.name ? `"${addr.name.replace(/(["\\])/g, '\\$1')}"` : name} <${addr.email}>`;
}

/**
 * Rejects CR/LF so nothing can inject headers.
 *
 * @param value - Header part.
 * @throws When it contains a line break.
 */
function assertHeaderSafe(value: string): void {
     if (/[\r\n]/.test(value)) throw new Error('Header value must not contain line breaks');
}

/**
 * Makes a Message-ID on the sender's domain.
 *
 * @param fromEmail - Sender address.
 * @returns `<random@domain>`.
 */
export function newMessageId(fromEmail: string): string {
     const domain = fromEmail.split('@')[1] || 'nokan.local';
     return `<${randomBytes(16).toString('hex')}@${domain}>`;
}

/**
 * Wraps base64 at 76 characters as MIME requires.
 *
 * @param b64 - Base64 text.
 * @returns Wrapped text with CRLF.
 */
function wrap76(b64: string): string {
     return b64.replace(/.{1,76}/g, '$&\r\n').trimEnd();
}

/**
 * Builds the raw message.
 *
 * @param mail - The e-mail.
 * @param messageId - Message-ID to use (from {@link newMessageId}).
 * @param date - Send date.
 * @returns Raw RFC 5322 text with CRLF line ends.
 */
export function buildRawEmail(mail: OutgoingEmail, messageId: string, date = new Date()): string {
     assertHeaderSafe(mail.subject);
     const subject = mail.inReplyTo && !/^re:/i.test(mail.subject) ? `Re: ${mail.subject}` : mail.subject;
     const headers: string[] = [
          `From: ${formatAddress(mail.from)}`,
          `To: ${formatAddress(mail.to)}`,
          `Subject: ${encodeHeader(subject)}`,
          `Date: ${date.toUTCString().replace('GMT', '+0000')}`,
          `Message-ID: ${messageId}`,
          'MIME-Version: 1.0',
          'Content-Type: text/plain; charset=UTF-8',
          'Content-Transfer-Encoding: base64',
     ];
     if (mail.inReplyTo) {
          assertHeaderSafe(mail.inReplyTo);
          headers.push(`In-Reply-To: ${mail.inReplyTo}`);
          const refs = [...(mail.references ?? []), mail.inReplyTo].filter((v, i, a) => a.indexOf(v) === i);
          refs.forEach(assertHeaderSafe);
          headers.push(`References: ${refs.join(' ')}`);
     }
     const unsub = [mail.unsubscribeMailto ? `<mailto:${mail.unsubscribeMailto}>` : null, mail.unsubscribeUrl ? `<${mail.unsubscribeUrl}>` : null].filter(Boolean);
     if (unsub.length) {
          unsub.forEach((u) => assertHeaderSafe(u as string));
          headers.push(`List-Unsubscribe: ${unsub.join(', ')}`);
          if (mail.unsubscribeUrl) headers.push('List-Unsubscribe-Post: List-Unsubscribe=One-Click');
     }
     const body = wrap76(Buffer.from(mail.text.replace(/\r?\n/g, '\r\n'), 'utf8').toString('base64'));
     return `${headers.join('\r\n')}\r\n\r\n${body}\r\n`;
}
