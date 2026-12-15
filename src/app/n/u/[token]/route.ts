/**
 * Unsubscribe link of newsletter e-mails, also the target of the
 * List-Unsubscribe header. GET shows a page with one button (scanners only
 * GET); POST unsubscribes, from the button or as an RFC 8058 one-click request.
 *
 * @module app/n/u/[token]/route
 */

import { getDb } from '@/server/db/client';
import { readNewsletterUnsubscribeToken } from '@/server/newsletter/links';
import { subscriberPageInfo, unsubscribeSubscriber } from '@/server/newsletter/subscribe';
import { esc, privacyFooter, publicPage } from '@/server/outreach/publicPage';
import { pageLook } from '@/server/newsletter/mails';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ token: string }> };

/** @returns Page for a broken link. */
const invalid = () => publicPage('Nieprawidłowy link', '<p>Ten link do wypisu jest niepełny. Odpisz na newsletter słowem „wypisz”, a usuniemy Twój adres.</p>', 404);

/** Page with the unsubscribe button. */
export async function GET(_req: Request, { params }: Params): Promise<Response> {
     const id = readNewsletterUnsubscribeToken((await params).token);
     if (id === 'preview') return publicPage('Podgląd linku wypisu', '<p>To jest link z maila testowego. W prawdziwym wydaniu wypisuje odbiorcę.</p>');
     const info = id ? await subscriberPageInfo(getDb(), id) : null;
     if (!info) return invalid();
     if (info.status === 'unsubscribed') return publicPage('Wypisano', `<p>Adres <strong>${esc(info.maskedEmail)}</strong> nie jest już na liście ${esc(info.listName)}.</p>${privacyFooter(info.privacyUrl)}`, 200, pageLook(info.theme, info.senderName ?? info.listName));
     return publicPage(`Wypis z newslettera ${info.listName}`, `<p>Adres <strong>${esc(info.maskedEmail)}</strong> nie dostanie więcej wydań.</p><form method="post"><button type="submit">Wypisz mnie</button></form><p></p>${privacyFooter(info.privacyUrl)}`, 200, pageLook(info.theme, info.senderName ?? info.listName));
}

/** Unsubscribes (button or one-click). */
export async function POST(_req: Request, { params }: Params): Promise<Response> {
     const id = readNewsletterUnsubscribeToken((await params).token);
     if (id === 'preview') return publicPage('Podgląd linku wypisu', '<p>Nic nie zmieniono.</p>');
     if (!id) return invalid();
     const info = await unsubscribeSubscriber(getDb(), id);
     if (!info) return invalid();
     return publicPage('Wypisano', `<p>Adres <strong>${esc(info.maskedEmail)}</strong> nie dostanie więcej wydań newslettera ${esc(info.listName)}.</p>${privacyFooter(info.privacyUrl)}`, 200, pageLook(info.theme, info.senderName ?? info.listName));
}
