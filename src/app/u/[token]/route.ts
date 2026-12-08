/**
 * Public unsubscribe endpoint of outreach e-mail, linked in every footer and in
 * the List-Unsubscribe header.
 *
 * GET shows a confirmation page with one button (link scanners only GET, so
 * they cannot unsubscribe anyone). POST unsubscribes: the page's button and the
 * RFC 8058 one-click request of mail clients ("List-Unsubscribe=One-Click").
 * The page carries the space's name, not Nokan's.
 *
 * @module app/u/[token]/route
 */

import { getDb } from '@/server/db/client';
import { optOut, optOutInfo } from '@/server/outreach/optOut';
import { readUnsubscribeToken } from '@/server/outreach/unsubscribe';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ token: string }> };

/**
 * @param value - Text.
 * @returns HTML-escaped text.
 */
function esc(value: string): string {
     return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/**
 * Renders a small standalone page.
 *
 * @param title - Heading.
 * @param body - Inner HTML (already escaped).
 * @param status - HTTP status.
 * @returns HTML response.
 */
function page(title: string, body: string, status = 200): Response {
     const html = `<!DOCTYPE html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title>
<style>body{margin:0;font:16px/1.5 system-ui,-apple-system,sans-serif;background:#f6f6f4;color:#1a1a1a;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px;box-sizing:border-box}main{background:#fff;border:1px solid #e3e3df;border-radius:12px;padding:32px;max-width:440px;width:100%}h1{font-size:20px;margin:0 0 12px}p{margin:0 0 16px;color:#444}button{font:inherit;font-weight:600;background:#1a1a1a;color:#fff;border:0;border-radius:999px;padding:10px 20px;cursor:pointer}a{color:inherit}small{color:#777}</style></head><body><main><h1>${esc(title)}</h1>${body}</main></body></html>`;
     return new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
}

/** @returns Page for a broken or unknown link. */
const invalid = () => page('Nieprawidłowy link', '<p>Ten link do wypisu jest niepełny albo wygasł. Odpisz na wiadomość słowem „wypisz”, a usuniemy Twój adres.</p>', 404);

/**
 * @param privacyUrl - Privacy notice of the space.
 * @returns Footer HTML.
 */
const privacy = (privacyUrl: string | null) => (privacyUrl ? `<small><a href="${esc(privacyUrl)}">Informacja o przetwarzaniu danych</a></small>` : '');

/** Confirmation page. */
export async function GET(_req: Request, { params }: Params): Promise<Response> {
     const { token } = await params;
     const id = readUnsubscribeToken(token);
     if (id === 'preview') return page('Podgląd linku wypisu', '<p>To jest link z podglądu sekwencji. W prawdziwym mailu wypisuje odbiorcę.</p>');
     const info = id ? await optOutInfo(getDb(), id) : null;
     if (!info) return invalid();
     return page(
          `Wypis z wiadomości ${info.workspaceName}`,
          `<p>Adres <strong>${esc(info.maskedEmail)}</strong> nie dostanie od nas więcej wiadomości tego typu.</p><form method="post"><button type="submit">Wypisz mnie</button></form><p></p>${privacy(info.privacyUrl)}`,
     );
}

/** Unsubscribes (page button or RFC 8058 one-click). */
export async function POST(req: Request, { params }: Params): Promise<Response> {
     const { token } = await params;
     const id = readUnsubscribeToken(token);
     if (id === 'preview') return page('Podgląd linku wypisu', '<p>Nic nie zmieniono.</p>');
     if (!id) return invalid();
     const form = await req.text().catch(() => '');
     const source = /List-Unsubscribe=One-Click/i.test(form) ? 'one_click' : 'link';
     const info = await optOut(getDb(), id, source);
     if (!info) return invalid();
     return page('Wypisano', `<p>Adres <strong>${esc(info.maskedEmail)}</strong> nie dostanie więcej wiadomości od ${esc(info.workspaceName)}.</p>${privacy(info.privacyUrl)}`);
}
