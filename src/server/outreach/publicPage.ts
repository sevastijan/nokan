/**
 * Small standalone HTML pages for public links (unsubscribe, newsletter
 * confirmation). No app chrome and no Nokan branding: the page speaks for the
 * space that sent the e-mail.
 *
 * @module server/outreach/publicPage
 */

/**
 * @param value - Text.
 * @returns HTML-escaped text.
 */
export function esc(value: string): string {
     return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Optional brand look of a page (newsletter lists set it); colours are "#RRGGBB" checked by the caller. */
export interface PageLook {
     logoUrl: string | null;
     color: string;
     background: string;
     logoAlt: string;
}

/**
 * Renders a page.
 *
 * @param title - Heading (escaped here).
 * @param body - Inner HTML (already escaped).
 * @param status - HTTP status.
 * @param look - Brand look; the neutral one when omitted.
 * @returns HTML response.
 */
export function publicPage(title: string, body: string, status = 200, look?: PageLook): Response {
     const color = look?.color ?? '#1a1a1a';
     const background = look?.background ?? '#f6f6f4';
     const logo = look?.logoUrl ? `<img class="logo" src="${esc(look.logoUrl)}" alt="${esc(look.logoAlt)}">` : '';
     const card = look ? 'border:0;border-radius:20px;padding:40px 36px' : 'border:1px solid #e3e3df;border-radius:12px;padding:32px';
     const heading = look ? `font-family:Georgia,'Times New Roman',serif;font-weight:400;font-size:28px;line-height:1.2;color:${color}` : 'font-size:20px';
     const html = `<!DOCTYPE html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title>
<style>body{margin:0;font:16px/1.5 system-ui,-apple-system,sans-serif;background:${background};color:#1a1a1a;display:flex;flex-direction:column;min-height:100vh;align-items:center;justify-content:center;padding:24px;box-sizing:border-box}.logo{display:block;height:44px;width:auto;margin:0 0 24px}main{background:#fff;${card};max-width:440px;width:100%;box-sizing:border-box}h1{${heading};margin:0 0 12px}p{margin:0 0 16px;color:#444}button{font:inherit;font-weight:600;background:${color};color:#fff;border:0;border-radius:999px;padding:12px 24px;cursor:pointer}a{color:inherit}small{color:#777}</style></head><body>${logo}<main><h1>${esc(title)}</h1>${body}</main></body></html>`;
     return new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
}

/**
 * @param privacyUrl - Privacy notice of the space.
 * @returns Footer HTML, empty without a URL.
 */
export function privacyFooter(privacyUrl: string | null): string {
     return privacyUrl ? `<small><a href="${esc(privacyUrl)}">Informacja o przetwarzaniu danych</a></small>` : '';
}
