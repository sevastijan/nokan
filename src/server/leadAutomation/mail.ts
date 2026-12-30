/**
 * The automatic e-mail of a scenario, in the card layout of newsletter issues: header band
 * with brand, headline and picture, numbered steps, buttons and a pixel that reports the
 * opening. The body stays one Markdown text, so it can be edited as a whole.
 *
 * @module server/leadAutomation/mail
 */

import { getAppUrl } from '@/app/lib/oauth/config';
import { resolveTheme } from '@/server/newsletter/mails';
import { markdownToHtml, markdownToText } from '@/server/newsletter/markdown';
import { buttonHtml, cardDocument, listHtml } from '@/server/newsletter/templates';
import { esc } from '@/server/outreach/publicPage';
import { renderLeadTemplate, type LeadTemplateData } from '@/lib/leadMessages';
import { readSignedId, signId } from '@/server/outreach/signedId';

const OPEN = 'lead-mail-open';

/** Page around the card, as in the FrostBase mails. */
const PAGE = '#f4f4f5';

/** A paragraph that is nothing but a link. */
const BUTTON = /^\[([^\]]+)\]\((https:\/\/[^\s)"]+)\)$/;

/** A numbered line with a bold title: "1. **Title** note". */
const STEP = /^\d+[.)]\s+\*\*([^*]+)\*\*\s*(.*)$/;

/** Look of a scenario's mail. */
export interface LeadMailLook {
     mail_color: string | null;
     mail_brand: string | null;
     mail_logo_url: string | null;
     mail_heading: string | null;
     mail_image_url: string | null;
     mail_footer: string | null;
}

/**
 * @param messageId - Message.
 * @param base - Address on the sender's domain that leads to /l/o; ours when empty.
 * @returns Address of the pixel that reports its opening.
 */
export function openPixelUrl(messageId: string, base?: string | null): string {
     return `${base || `${getAppUrl()}/l/o`}/${signId(OPEN, messageId)}`;
}

/**
 * @param token - Token from the pixel's address.
 * @returns Message id, or null when the token is not ours.
 */
export function readOpenToken(token: string): string | null {
     return readSignedId(OPEN, token);
}

/**
 * The second and later buttons: outlined, so one main action stands out.
 *
 * @param label - Text.
 * @param url - https link.
 * @returns Button HTML.
 */
function outlineButton(label: string, url: string): string {
     return `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border:1px solid #0a0a0b;border-radius:999px"><a href="${esc(url)}" style="display:inline-block;padding:11px 24px;border-radius:999px;font-weight:600;color:#0a0a0b;text-decoration:none">${esc(label)}</a></td></tr></table>`;
}

/**
 * @param markdown - Body with the fields already filled in.
 * @param accent - Colour of the main button's arrow.
 * @returns Body HTML: steps, buttons and rules drawn, the rest as plain Markdown.
 */
function bodyHtml(markdown: string, accent: string): string {
     let buttons = 0;
     return markdown
          .replace(/\r\n?/g, '\n')
          .split(/\n{2,}/)
          .map((raw) => {
               const block = raw.trim();
               if (block === '---') return '<div style="margin:24px 0 16px;border-top:1px solid #e4e4e7;font-size:0;line-height:0">&nbsp;</div>';
               const link = BUTTON.exec(block);
               if (link) return `<div style="margin:0 0 24px">${buttons++ ? outlineButton(link[1], link[2]) : buttonHtml({ label: link[1], url: link[2] }, accent)}</div>`;
               const steps = block.split('\n').map((line) => STEP.exec(line.trim()));
               if (steps.every((step) => step !== null)) return listHtml(steps.map(([, title, note]) => ({ title, note })), true);
               return markdownToHtml(block);
          })
          .join('');
}

/**
 * Fills a ready HTML design. Values come from an ad form, so they are escaped.
 *
 * @param template - HTML with {{fields}} and {{#sections}}, or null.
 * @param data - Values.
 * @returns HTML for one lead, or null without a design.
 */
export function fillLeadHtml(template: string | null, data: LeadTemplateData): string | null {
     return template ? renderLeadTemplate(template, { ...data, imie: esc(data.imie), firma: esc(data.firma) }) : null;
}

/**
 * @param html - Whole HTML document.
 * @param pixel - Pixel image, or ''.
 * @returns The document with the pixel at the end of its body.
 */
function withPixel(html: string, pixel: string): string {
     const end = html.toLowerCase().lastIndexOf('</body>');
     return end < 0 ? html + pixel : html.slice(0, end) + pixel + html.slice(end);
}

/**
 * @param markdown - Body with the fields already filled in.
 * @param look - Look of the scenario's mail.
 * @param pixelUrl - Address that reports the opening; left out in a test mail.
 * @param ownHtml - Filled-in ready design, used instead of the card layout.
 * @returns HTML and text parts.
 */
export function renderLeadMail(markdown: string, look: LeadMailLook, pixelUrl?: string, ownHtml?: string | null): { html: string; text: string } {
     const theme = resolveTheme({ logoUrl: look.mail_logo_url, color: look.mail_color, background: PAGE });
     const pixel = pixelUrl ? `<img src="${esc(pixelUrl)}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0">` : '';
     const text = [look.mail_heading ?? '', markdownToText(markdown), look.mail_footer ? markdownToText(look.mail_footer) : ''].filter(Boolean).join('\n\n');
     if (ownHtml) return { html: withPixel(ownHtml, pixel), text };
     const html = cardDocument(
          { header: look.mail_heading ? 'ink' : 'plain', image: true },
          {
               content: { heading: look.mail_heading ?? undefined, image: look.mail_image_url ? { url: look.mail_image_url, alt: `Ekran programu ${look.mail_brand ?? ''}`.trim() } : undefined },
               brand: { listName: look.mail_brand ?? '', legalFooter: null, privacyUrl: null },
               theme,
               inner: bodyHtml(markdown, theme.color) + pixel,
               preheader: null,
               footer: () => (look.mail_footer ? markdownToHtml(look.mail_footer) : ''),
          },
     );
     return { html, text };
}
