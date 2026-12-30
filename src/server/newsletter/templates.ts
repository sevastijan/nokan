/**
 * Layouts of newsletter issues. Every template is an entry of
 * {@link ISSUE_TEMPLATES} with the same interface, so adding one never touches
 * rendering or sending. The four built-in layouts share one table skeleton
 * (mail clients need tables and inline styles) and differ only in their
 * {@link LayoutSpec}.
 *
 * Field values come from users: they are checked by {@link readIssueContent}
 * and escaped here; addresses are limited to https.
 *
 * @module server/newsletter/templates
 */

import type { NewsletterIssueContent, NewsletterIssueRow, NewsletterTemplateId } from '@/app/types/newsletterTypes';
import { esc } from '@/server/outreach/publicPage';
import { footer, resolveTheme, type MailBrand, type ResolvedTheme } from './mails';
import { markdownToHtml, markdownToText } from './markdown';

/** What a template gets to render one mail. */
export interface TemplateInput {
     /** Preheader and Markdown body of the issue. */
     issue: { preheader: string | null; body: string };
     /** Checked fields of the layout. */
     content: NewsletterIssueContent;
     /** List and space. */
     brand: MailBrand;
     /** The recipient's unsubscribe link. */
     unsubscribeUrl: string;
}

/** One layout of an issue. */
export interface IssueTemplate {
     /** Name shown when picking the layout. */
     label: string;
     /**
      * @param input - Issue, fields, brand and unsubscribe link.
      * @returns HTML document and its text part.
      */
     render(input: TemplateInput): { html: string; text: string };
}

/** Limits of the fields. */
const LIMITS = { heading: 200, kicker: 120, alt: 200, url: 500, rows: 12, title: 120, note: 200, aside: 40, closing: 5000, label: 60, name: 100, role: 150 } as const;

const FONT = "-apple-system,'Segoe UI',Roboto,Arial,sans-serif";
const INK = '#0a0a0b';
const MUTED = '#52525b';
const HAIRLINE = '#e4e4e7';
const ALERT = '#b42318';

/** An https address that cannot break out of an attribute. */
const HTTPS_URL_RE = /^https:\/\/[^\s"'<>]+$/;

/**
 * @param value - Address typed by a user.
 * @returns The address when it is a well-formed https URL, otherwise null.
 */
function httpsUrl(value: unknown): string | null {
     if (typeof value !== 'string') return null;
     const url = value.trim();
     if (url.length > LIMITS.url || !HTTPS_URL_RE.test(url) || !URL.canParse(url)) return null;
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
          if (value.length > LIMITS[key]) problems.push(`${what}: najwyżej ${LIMITS[key]} znaków`);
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
          else if (!alt || alt.length > LIMITS.alt) problems.push(`Zdjęcie: dodaj opis (najwyżej ${LIMITS.alt} znaków)`);
          else content.image = { url, alt };
     }

     if (src.rows !== undefined && src.rows !== null) {
          const rows = Array.isArray(src.rows) ? src.rows.map(readRow) : null;
          if (!rows) problems.push('Lista: nieprawidłowy format');
          else if (rows.length > LIMITS.rows) problems.push(`Lista: najwyżej ${LIMITS.rows} wierszy`);
          else if (rows.includes(null)) problems.push(`Lista: każdy wiersz potrzebuje tytułu (najwyżej ${LIMITS.title} znaków)`);
          else if (rows.length) content.rows = rows as NewsletterIssueRow[];
     }

     const button = record(src.button);
     if (button && (text(button.label) || text(button.url))) {
          const url = httpsUrl(button.url);
          const label = text(button.label);
          if (!url) problems.push('Przycisk: link musi zaczynać się od https://');
          else if (!label || label.length > LIMITS.label) problems.push(`Przycisk: podaj tekst (najwyżej ${LIMITS.label} znaków)`);
          else content.button = { label, url };
     }

     const signature = record(src.signature);
     if (signature && text(signature.name)) {
          const name = text(signature.name);
          const role = text(signature.role);
          if (name.length > LIMITS.name || role.length > LIMITS.role) problems.push('Podpis jest za długi');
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
     if (!src || !title || title.length > LIMITS.title || note.length > LIMITS.note || aside.length > LIMITS.aside) return null;
     return { title, ...(note ? { note } : {}), ...(aside ? { aside } : {}), ...(src.alert === true ? { alert: true } : {}) };
}

/**
 * @param hex - "#RRGGBB".
 * @returns WCAG relative luminance.
 */
function luminance(hex: string): number {
     const [r, g, b] = [1, 3, 5].map((i) => {
          const c = parseInt(hex.slice(i, i + 2), 16) / 255;
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
     });
     return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * @param a - "#RRGGBB".
 * @param b - "#RRGGBB".
 * @returns WCAG contrast ratio of the two colours.
 */
function contrast(a: string, b: string): number {
     const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
     return (hi + 0.05) / (lo + 0.05);
}

/**
 * Text colour for a coloured band: white when it reaches 4.5:1, otherwise ink,
 * and black for the few mid-tones where ink falls just short.
 *
 * @param background - "#RRGGBB" of the band.
 * @returns Text colour with at least 4.5:1 contrast.
 */
export function readableOn(background: string): string {
     return ['#ffffff', INK].find((c) => contrast(c, background) >= 4.5) ?? '#000000';
}

/** How one of the built-in layouts differs from the others. */
interface LayoutSpec {
     /** Band behind the brand and the headline: list colour, white card, or ink. */
     header: 'accent' | 'plain' | 'ink';
     /** Headline set as a big date with the kicker above it. */
     bigDate?: boolean;
     /** Shows the image under the header. */
     image?: boolean;
     /** Rows are numbered steps instead of a list with values on the right. */
     steps?: boolean;
     /** Shows the signature under the button. */
     signature?: boolean;
}

/**
 * @param spec - Layout.
 * @param content - Fields.
 * @param brand - List and space.
 * @param theme - Resolved look of the list.
 * @returns Header cell: brand line and headline.
 */
function headerRow(spec: LayoutSpec, content: NewsletterIssueContent, brand: MailBrand, theme: ResolvedTheme): string {
     const background = spec.header === 'accent' ? theme.color : spec.header === 'ink' ? INK : null;
     const color = background ? readableOn(background) : INK;
     const logo = theme.logoUrl ? `<td style="padding-right:10px"><img src="${esc(theme.logoUrl)}" alt="" height="28" style="display:block;height:28px;width:auto;border:0;outline:none"></td>` : '';
     const name = `<table role="presentation" cellpadding="0" cellspacing="0"><tr>${logo}<td style="font:800 18px/1 ${FONT};letter-spacing:-0.01em;color:${color}">${esc(brand.listName)}</td></tr></table>`;
     let headline = '';
     if (spec.bigDate && (content.heading || content.kicker)) {
          const kicker = content.kicker ? `<span style="display:block;font:600 17px/1.4 ${FONT};letter-spacing:0">${esc(content.kicker)}</span>` : '';
          const date = content.heading ? `<span class="nk-date" style="display:block;margin-top:4px;font:800 92px/1 ${FONT};letter-spacing:-0.045em">${esc(content.heading)}</span>` : '';
          headline = `<h1 style="margin:32px 0 0;font-weight:400;color:${color}">${kicker}${date}</h1>`;
     } else if (content.heading) {
          headline = `<h1 class="nk-h1" style="margin:32px 0 0;font:800 38px/1.08 ${FONT};letter-spacing:-0.03em;color:${color}">${esc(content.heading)}</h1>`;
     }
     const style = background ? `padding:24px 32px 24px;background:${background};border-radius:17px 17px 0 0` : 'padding:24px 32px 0';
     return `<tr><td class="nk-pad" style="${style}">${name}${headline}</td></tr>`;
}

/**
 * @param rows - Rows of the list.
 * @param steps - Numbered steps instead of values on the right.
 * @returns List table, or '' without rows.
 */
function listHtml(rows: NewsletterIssueRow[] | undefined, steps: boolean): string {
     if (!rows?.length) return '';
     const cell = `padding:12px 0;border-bottom:1px solid ${HAIRLINE};vertical-align:top`;
     const hasAside = !steps && rows.some((r) => r.aside);
     const body = rows
          .map((row, i) => {
               if (steps) {
                    const note = row.note ? ` ${esc(row.note)}` : '';
                    return `<tr><td width="36" style="${cell};font:800 20px/1.2 ${FONT};color:${INK}">${i + 1}</td><td style="${cell};font:400 15px/1.5 ${FONT};color:${MUTED}"><strong style="font-weight:600;color:${INK}">${esc(row.title)}</strong>${note}</td></tr>`;
               }
               const note = row.note ? `<span style="display:block;font:400 14px/1.5 ${FONT};color:${MUTED}">${esc(row.note)}</span>` : '';
               const main = `<strong style="display:block;font:600 16px/1.4 ${FONT};color:${INK}">${esc(row.title)}</strong>${note}`;
               if (!row.aside) return `<tr><td${hasAside ? ' colspan="2"' : ''} style="${cell}">${main}</td></tr>`;
               return `<tr><td style="${cell}">${main}</td><td align="right" style="${cell};padding-left:16px;white-space:nowrap;font:600 14px/1.5 ${FONT};color:${row.alert ? ALERT : INK}">${esc(row.aside)}</td></tr>`;
          })
          .join('');
     return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;border-top:2px solid ${INK}">${body}</table>`;
}

/**
 * @param button - Label and https link.
 * @param accent - List colour, used for the arrow dot.
 * @returns Pill button, or '' without one.
 */
function buttonHtml(button: NewsletterIssueContent['button'], accent: string): string {
     if (!button) return '';
     const dot = `<span style="display:inline-block;width:24px;height:24px;margin-left:12px;border-radius:999px;background:${accent};color:${readableOn(accent)};text-align:center;font:700 16px/24px Arial,sans-serif;vertical-align:top">&#8250;</span>`;
     return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 4px"><tr><td style="border-radius:999px;background:${INK}"><a href="${esc(button.url)}" style="display:inline-block;padding:12px 12px 12px 24px;border-radius:999px;font:600 16px/24px ${FONT};color:#ffffff;text-decoration:none">${esc(button.label)}${dot}</a></td></tr></table>`;
}

/**
 * @param signature - Name and role.
 * @returns Signature block, or '' without one.
 */
function signatureHtml(signature: NewsletterIssueContent['signature']): string {
     if (!signature) return '';
     const role = signature.role ? `<br><span style="color:${MUTED}">${esc(signature.role)}</span>` : '';
     return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:24px;border-top:1px solid ${HAIRLINE}"><tr><td style="padding-top:16px;font:400 14px/1.55 ${FONT};color:${INK}"><strong style="font-weight:600">${esc(signature.name)}</strong>${role}</td></tr></table>`;
}

/**
 * @param brand - List and space.
 * @param unsubscribeUrl - The recipient's unsubscribe link.
 * @param color - Text colour readable on the page background.
 * @returns Footer under the card: why the mail came, unsubscribe, privacy, legal line.
 */
function footerHtml(brand: MailBrand, unsubscribeUrl: string, color: string): string {
     const link = `color:${color}`;
     const links = [`<a href="${esc(unsubscribeUrl)}" style="${link}">Wypisz się</a>`, brand.privacyUrl ? `<a href="${esc(brand.privacyUrl)}" style="${link}">Prywatność</a>` : ''].filter(Boolean).join(' &nbsp; ');
     return [`Ten adres jest na liście newslettera ${esc(brand.listName)}.`, links, brand.legalFooter ? esc(brand.legalFooter) : ''].filter(Boolean).join('<br>');
}

/**
 * @param spec - Layout.
 * @param input - Issue, fields, brand and unsubscribe link.
 * @returns Text part: the same content in reading order, links written out.
 */
function layoutText(spec: LayoutSpec, { issue, content, brand, unsubscribeUrl }: TemplateInput): string {
     const rows = (content.rows ?? []).map((row, i) => {
          const lead = spec.steps ? `${i + 1}. ` : '- ';
          const note = row.note ? `${/[.:!?]$/.test(row.title) ? ' ' : ': '}${row.note}` : '';
          return `${lead}${row.title}${note}${!spec.steps && row.aside ? ` (${row.aside})` : ''}`;
     });
     const blocks = [
          [spec.bigDate ? content.kicker : '', content.heading].filter(Boolean).join('\n'),
          markdownToText(issue.body),
          rows.join('\n'),
          content.closing ? markdownToText(content.closing) : '',
          content.button ? `${content.button.label}: ${content.button.url}` : '',
          spec.signature && content.signature ? [content.signature.name, content.signature.role].filter(Boolean).join('\n') : '',
     ];
     return `${blocks.filter(Boolean).join('\n\n')}\n\n--\n${footer(brand, unsubscribeUrl).text}`;
}

/**
 * Builds a template from the shared skeleton.
 *
 * @param label - Name of the layout.
 * @param spec - What sets it apart.
 * @returns Template for the registry.
 */
function layoutTemplate(label: string, spec: LayoutSpec): IssueTemplate {
     return {
          label,
          render(input) {
               const { issue, content, brand, unsubscribeUrl } = input;
               const theme = resolveTheme(brand.theme);
               const bandColor = spec.header === 'accent' ? theme.color : spec.header === 'ink' ? INK : '#ffffff';
               const image = spec.image && content.image ? `<tr><td style="background:${bandColor};font-size:0;line-height:0"><img src="${esc(content.image.url)}" alt="${esc(content.image.alt)}" width="600" style="display:block;width:100%;height:auto;border:0;outline:none"></td></tr>` : '';
               const inner = [markdownToHtml(issue.body), listHtml(content.rows, !!spec.steps), content.closing ? markdownToHtml(content.closing) : '', buttonHtml(content.button, theme.color), spec.signature ? signatureHtml(content.signature) : ''].join('');
               const body = inner ? `<tr><td class="nk-pad" style="padding:28px 32px;font:400 16px/1.6 ${FONT};color:${INK}">${inner}</td></tr>` : '';
               const footerColor = contrast(MUTED, theme.background) >= 4.5 ? MUTED : readableOn(theme.background);
               const preheader = issue.preheader ? `<div style="display:none;max-height:0;overflow:hidden">${esc(issue.preheader)}</div>` : '';
               // Phones get tighter padding and smaller headlines; clients that drop the style block keep the inline sizes
               const phone = '<style>@media (max-width:480px){.nk-pad{padding-left:20px!important;padding-right:20px!important}.nk-h1{font-size:32px!important}.nk-date{font-size:66px!important}}</style>';
               const html = `<!DOCTYPE html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light">${phone}</head><body style="margin:0;background:${theme.background};font:16px/1.6 ${FONT};color:${INK}">${preheader}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${theme.background}"><tr><td align="center" style="padding:32px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid #c4c4cc;border-radius:18px">${headerRow(spec, content, brand, theme)}${image}${body}</table><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px"><tr><td align="center" style="padding:18px 8px 0;font:400 12px/1.6 ${FONT};color:${footerColor}">${footerHtml(brand, unsubscribeUrl, footerColor)}</td></tr></table></td></tr></table></body></html>`;
               return { html, text: layoutText(spec, input) };
          },
     };
}

/**
 * Every layout an issue can use. A new one is an entry here (and its id in
 * NewsletterTemplateId); rendering, preview and sending stay as they are.
 */
export const ISSUE_TEMPLATES: Record<NewsletterTemplateId, IssueTemplate> = {
     feature: layoutTemplate('Jedna funkcja', { header: 'accent', image: true }),
     deadline: layoutTemplate('Termin', { header: 'accent', bigDate: true }),
     reminder: layoutTemplate('Przypomnienie', { header: 'plain' }),
     presentation: layoutTemplate('Prezentacja', { header: 'ink', image: true, steps: true, signature: true }),
};

/**
 * @param id - Template id as stored or sent.
 * @returns The template, or undefined for an empty or unknown id (plain frame).
 */
export function findIssueTemplate(id: unknown): IssueTemplate | undefined {
     return typeof id === 'string' && Object.hasOwn(ISSUE_TEMPLATES, id) ? (ISSUE_TEMPLATES as Record<string, IssueTemplate>)[id] : undefined;
}
