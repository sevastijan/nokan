/**
 * The automatic e-mail of a scenario: light HTML with a text part, a button for every
 * paragraph that is only a link, and a pixel that reports the opening.
 *
 * @module server/leadAutomation/mail
 */

import { getAppUrl } from '@/app/lib/oauth/config';
import { frame, HEX_COLOR_RE, DEFAULT_THEME } from '@/server/newsletter/mails';
import { markdownToHtml, markdownToText } from '@/server/newsletter/markdown';
import { esc } from '@/server/outreach/publicPage';
import { readSignedId, signId } from '@/server/outreach/signedId';

const OPEN = 'lead-mail-open';

/** A paragraph that is nothing but a link. */
const BUTTON = /^\[([^\]]+)\]\((https:\/\/[^\s)"]+)\)$/;

/**
 * @param messageId - Message.
 * @returns Address of the pixel that reports its opening.
 */
export function openPixelUrl(messageId: string): string {
     return `${getAppUrl()}/l/o/${signId(OPEN, messageId)}`;
}

/**
 * @param token - Token from the pixel's address.
 * @returns Message id, or null when the token is not ours.
 */
export function readOpenToken(token: string): string | null {
     return readSignedId(OPEN, token);
}

/**
 * @param markdown - Body with the fields already filled in.
 * @param look - Button colour and the pixel (left out in a test mail).
 * @returns HTML and text parts.
 */
export function renderLeadMail(markdown: string, look: { color: string | null; pixelUrl?: string }): { html: string; text: string } {
     const color = look.color && HEX_COLOR_RE.test(look.color) ? look.color : DEFAULT_THEME.color;
     const inner = markdown
          .split(/\n{2,}/)
          .map((block) => {
               const button = BUTTON.exec(block.trim());
               if (!button) return markdownToHtml(block);
               return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px"><tr><td style="border-radius:999px;background:${color}"><a href="${esc(button[2])}" style="display:inline-block;color:#ffffff;text-decoration:none;font-weight:600;border-radius:999px;padding:13px 26px">${esc(button[1])}</a></td></tr></table>`;
          })
          .join('');
     const pixel = look.pixelUrl ? `<img src="${esc(look.pixelUrl)}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0">` : '';
     return { html: frame(inner + pixel, ''), text: markdownToText(markdown) };
}
