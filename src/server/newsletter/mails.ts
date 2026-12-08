/**
 * Layout of newsletter e-mails: the confirmation request and the frame around
 * an issue. Plain, light HTML with a text part; the footer always carries the
 * unsubscribe link and the space's legal line.
 *
 * @module server/newsletter/mails
 */

import { esc } from '@/server/outreach/publicPage';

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
}

/**
 * @param inner - Body HTML (already safe).
 * @param footer - Footer HTML (already safe).
 * @param preheader - Hidden preview text.
 * @returns Full HTML document.
 */
export function frame(inner: string, footer: string, preheader = ''): string {
     return `<!DOCTYPE html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#f6f6f4;font:16px/1.6 -apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#1a1a1a">${preheader ? `<div style="display:none;max-height:0;overflow:hidden">${esc(preheader)}</div>` : ''}<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid #e3e3df;border-radius:12px"><tr><td style="padding:32px">${inner}</td></tr></table><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px"><tr><td style="padding:16px 32px;font-size:12px;line-height:1.5;color:#777">${footer}</td></tr></table></td></tr></table></body></html>`;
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
export function confirmationMail(brand: MailBrand, url: string): RenderedMail {
     const name = esc(brand.listName);
     const inner = `<h1 style="font-size:20px;margin:0 0 16px">Potwierdź zapis</h1><p style="margin:0 0 16px">Ktoś (pewnie Ty) zapisał ten adres do newslettera <strong>${name}</strong>. Kliknij, żeby potwierdzić:</p><p style="margin:0 0 24px"><a href="${esc(url)}" style="display:inline-block;background:#1a1a1a;color:#ffffff;text-decoration:none;font-weight:600;border-radius:999px;padding:12px 24px">Potwierdzam zapis</a></p><p style="margin:0;font-size:14px;color:#555">Jeśli to nie Ty, zignoruj tę wiadomość. Bez potwierdzenia nie wyślemy nic więcej.</p>`;
     const foot = footer(brand, null);
     return {
          subject: `Potwierdź zapis: ${brand.listName}`,
          html: frame(inner, foot.html, 'Jedno kliknięcie i gotowe'),
          text: `Potwierdź zapis do newslettera ${brand.listName}:\n${url}\n\nJeśli to nie Ty, zignoruj tę wiadomość. Bez potwierdzenia nie wyślemy nic więcej.\n\n${foot.text}`,
     };
}
