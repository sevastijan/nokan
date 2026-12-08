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

/**
 * Renders a page.
 *
 * @param title - Heading (escaped here).
 * @param body - Inner HTML (already escaped).
 * @param status - HTTP status.
 * @returns HTML response.
 */
export function publicPage(title: string, body: string, status = 200): Response {
     const html = `<!DOCTYPE html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title>
<style>body{margin:0;font:16px/1.5 system-ui,-apple-system,sans-serif;background:#f6f6f4;color:#1a1a1a;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px;box-sizing:border-box}main{background:#fff;border:1px solid #e3e3df;border-radius:12px;padding:32px;max-width:440px;width:100%}h1{font-size:20px;margin:0 0 12px}p{margin:0 0 16px;color:#444}button{font:inherit;font-weight:600;background:#1a1a1a;color:#fff;border:0;border-radius:999px;padding:10px 20px;cursor:pointer}a{color:inherit}small{color:#777}</style></head><body><main><h1>${esc(title)}</h1>${body}</main></body></html>`;
     return new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
}

/**
 * @param privacyUrl - Privacy notice of the space.
 * @returns Footer HTML, empty without a URL.
 */
export function privacyFooter(privacyUrl: string | null): string {
     return privacyUrl ? `<small><a href="${esc(privacyUrl)}">Informacja o przetwarzaniu danych</a></small>` : '';
}
