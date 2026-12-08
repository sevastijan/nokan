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
import { esc, privacyFooter as privacy, publicPage as page } from '@/server/outreach/publicPage';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ token: string }> };

/** @returns Page for a broken or unknown link. */
const invalid = () => page('Nieprawidłowy link', '<p>Ten link do wypisu jest niepełny albo wygasł. Odpisz na wiadomość słowem „wypisz”, a usuniemy Twój adres.</p>', 404);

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
