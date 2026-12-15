/**
 * Layout of newsletter e-mails: the confirmation request and the frame around
 * an issue. Plain, light HTML with a text part; the footer always carries the
 * unsubscribe link and the space's legal line.
 *
 * @module server/newsletter/mails
 */

import { esc, type PageLook } from '@/server/outreach/publicPage';

/** Rendered e-mail. */
export interface RenderedMail {
     subject: string;
     html: string;
     text: string;
}

/** What the frame needs from the list and its space. */
export interface MailBrand {
     listName: string;
     legalFooter: string | null;
     privacyUrl: string | null;
     /** Optional look of the list's mails; missing fields fall back to the neutral defaults. */
     theme?: MailTheme;
}

/** Brand look of a list: logo above the card, accent for headings and buttons, page background. */
export interface MailTheme {
     /** https URL of a PNG or JPG logo (SVG does not show in most mail clients). */
     logoUrl?: string | null;
     /** Accent colour, "#RRGGBB": headings, buttons, links. */
     color?: string | null;
     /** Background around the card, "#RRGGBB". */
     background?: string | null;
}

/** Neutral look used when a list sets nothing. */
export const DEFAULT_THEME = { color: '#1a1a1a', background: '#f6f6f4' } as const;

/** Accepted colour format. */
export const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

/** Resolved theme with every colour set. */
export interface ResolvedTheme {
     logoUrl: string | null;
     color: string;
     background: string;
}

/**
 * Fills the gaps of a list theme with the defaults and drops invalid values,
 * so a broken setting can never inject markup into the mail.
 *
 * @param theme - Theme of the list, if any.
 * @returns Theme with every field usable.
 */
export function resolveTheme(theme?: MailTheme | null): ResolvedTheme {
     const color = theme?.color && HEX_COLOR_RE.test(theme.color) ? theme.color : DEFAULT_THEME.color;
     const background = theme?.background && HEX_COLOR_RE.test(theme.background) ? theme.background : DEFAULT_THEME.background;
     const logoUrl = theme?.logoUrl && /^https:\/\/[^\s"'<>]+$/.test(theme.logoUrl) ? theme.logoUrl : null;
     return { logoUrl, color, background };
}

/**
 * @param list - List row with its brand columns.
 * @returns Theme for {@link MailBrand}.
 */
export function themeOfList(list: { brand_logo_url: string | null; brand_color: string | null; brand_background: string | null }): MailTheme {
     return { logoUrl: list.brand_logo_url, color: list.brand_color, background: list.brand_background };
}

/**
 * @param theme - Theme of the list.
 * @param logoAlt - Alt text of the logo.
 * @returns Look for {@link publicPage}, or undefined when the list sets nothing (neutral page).
 */
export function pageLook(theme: MailTheme | null | undefined, logoAlt: string): PageLook | undefined {
     if (!theme || (!theme.logoUrl && !theme.color && !theme.background)) return undefined;
     return { ...resolveTheme(theme), logoAlt };
}

/**
 * @param inner - Body HTML (already safe).
 * @param footer - Footer HTML (already safe).
 * @param preheader - Hidden preview text.
 * @param theme - Look of the list; neutral when omitted.
 * @param logoAlt - Alt text of the logo (the sender's name).
 * @returns Full HTML document.
 */
export function frame(inner: string, footer: string, preheader = '', theme?: MailTheme | null, logoAlt = ''): string {
     const t = resolveTheme(theme);
     const logo = t.logoUrl
          ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px"><tr><td align="center" style="padding:8px 0 24px"><img src="${esc(t.logoUrl)}" alt="${esc(logoAlt)}" height="44" style="display:block;height:44px;width:auto;border:0;outline:none"></td></tr></table>`
          : '';
     return `<!DOCTYPE html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head><body style="margin:0;background:${t.background};font:16px/1.6 -apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#1a1a1a">${preheader ? `<div style="display:none;max-height:0;overflow:hidden">${esc(preheader)}</div>` : ''}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${t.background}"><tr><td align="center" style="padding:32px 12px">${logo}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:20px"><tr><td style="padding:40px 36px">${inner}</td></tr></table><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px"><tr><td align="center" style="padding:20px 32px;font-size:12px;line-height:1.6;color:#6b6b6b">${footer}</td></tr></table></td></tr></table></body></html>`;
}

/**
 * @param brand - List and space.
 * @param unsubscribeUrl - Unsubscribe link, or null when there is nothing to leave yet.
 * @returns Footer HTML and text.
 */
export function footer(brand: MailBrand, unsubscribeUrl: string | null): { html: string; text: string } {
     const parts = [
          unsubscribeUrl ? `<a href="${esc(unsubscribeUrl)}" style="color:#777">Wypisz się z newslettera ${esc(brand.listName)}</a>` : '',
          brand.privacyUrl ? `<a href="${esc(brand.privacyUrl)}" style="color:#777">Informacja o przetwarzaniu danych</a>` : '',
          brand.legalFooter ? esc(brand.legalFooter) : '',
     ].filter(Boolean);
     const text = [unsubscribeUrl ? `Wypisz się: ${unsubscribeUrl}` : '', brand.privacyUrl ? `Dane osobowe: ${brand.privacyUrl}` : '', brand.legalFooter ?? ''].filter(Boolean).join('\n');
     return { html: parts.join('<br>'), text };
}

/**
 * Confirmation request of a double opt-in subscription.
 *
 * @param brand - List and space.
 * @param url - Confirmation link.
 * @returns E-mail.
 */
export function confirmationMail(brand: MailBrand, url: string, senderName: string | null = null): RenderedMail {
     const name = esc(brand.listName);
     const t = resolveTheme(brand.theme);
     const inner = `<h1 style="font-family:Georgia,'Times New Roman',serif;font-weight:400;font-size:30px;line-height:1.2;margin:0 0 20px;color:${t.color}">Jeszcze jedno kliknięcie</h1><p style="margin:0 0 16px;color:#333">Ktoś (pewnie Ty) zapisał ten adres do newslettera <strong style="color:${t.color}">${name}</strong>. Potwierdź, że to Ty:</p><table role="presentation" cellpadding="0" cellspacing="0" style="margin:28px 0"><tr><td style="border-radius:999px;background:${t.color}"><a href="${esc(url)}" style="display:inline-block;color:#ffffff;text-decoration:none;font-weight:600;font-size:16px;border-radius:999px;padding:15px 32px">Potwierdzam zapis</a></td></tr></table><p style="margin:0;font-size:14px;color:#6b6b6b">Jeśli to nie Ty, zignoruj tę wiadomość. Bez potwierdzenia nie wyślemy nic więcej.</p>`;
     const foot = footer(brand, null);
     return {
          subject: `Potwierdź zapis: ${brand.listName}`,
          html: frame(inner, foot.html, 'Jedno kliknięcie i gotowe', brand.theme, senderName ?? brand.listName),
          text: `Potwierdź zapis do newslettera ${brand.listName}:\n${url}\n\nJeśli to nie Ty, zignoruj tę wiadomość. Bez potwierdzenia nie wyślemy nic więcej.\n\n${foot.text}`,
     };
}
