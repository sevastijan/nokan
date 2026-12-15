/**
 * Confirmation link of a newsletter subscription (double opt-in).
 *
 * GET shows a page with one button, because mail scanners open links and must
 * not confirm anyone. POST confirms and sends the person to the list's
 * thank-you page when one is set.
 *
 * @module app/n/c/[token]/route
 */

import { getDb } from '@/server/db/client';
import { readConfirmToken } from '@/server/newsletter/links';
import { confirmSubscription, subscriberPageInfo } from '@/server/newsletter/subscribe';
import { esc, privacyFooter, publicPage } from '@/server/outreach/publicPage';
import { pageLook } from '@/server/newsletter/mails';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ token: string }> };

/** @returns Page for a broken link. */
const invalid = () => publicPage('Nieprawidłowy link', '<p>Ten link jest niepełny albo nieaktualny. Zapisz się ponownie przez formularz na stronie.</p>', 404);

/** Page with the confirm button. */
export async function GET(_req: Request, { params }: Params): Promise<Response> {
     const id = readConfirmToken((await params).token);
     const info = id ? await subscriberPageInfo(getDb(), id) : null;
     if (!info) return invalid();
     if (info.status === 'subscribed') return publicPage('Zapis potwierdzony', `<p>Adres <strong>${esc(info.maskedEmail)}</strong> jest już na liście ${esc(info.listName)}.</p>${privacyFooter(info.privacyUrl)}`, 200, pageLook(info.theme, info.senderName ?? info.listName));
     if (info.status !== 'pending') return publicPage('Link nieaktualny', `<p>Ten adres nie czeka na potwierdzenie. Żeby wrócić na listę ${esc(info.listName)}, zapisz się ponownie przez formularz.</p>`, 200, pageLook(info.theme, info.senderName ?? info.listName));
     return publicPage(`Newsletter ${info.listName}`, `<p>Potwierdź zapis adresu <strong>${esc(info.maskedEmail)}</strong>.</p><form method="post"><button type="submit">Potwierdzam zapis</button></form><p></p>${privacyFooter(info.privacyUrl)}`, 200, pageLook(info.theme, info.senderName ?? info.listName));
}

/** Confirms. */
export async function POST(_req: Request, { params }: Params): Promise<Response> {
     const id = readConfirmToken((await params).token);
     if (!id) return invalid();
     const info = await confirmSubscription(getDb(), id);
     if (!info) return invalid();
     if (info.status !== 'subscribed') return publicPage('Link nieaktualny', `<p>Ten adres nie czeka na potwierdzenie. Żeby wrócić na listę ${esc(info.listName)}, zapisz się ponownie przez formularz.</p>`, 200, pageLook(info.theme, info.senderName ?? info.listName));
     if (info.redirectUrl) return Response.redirect(info.redirectUrl, 303);
     return publicPage('Zapis potwierdzony', `<p>Dziękujemy. Adres <strong>${esc(info.maskedEmail)}</strong> jest na liście ${esc(info.listName)}. W każdym mailu znajdziesz link do wypisu.</p>${privacyFooter(info.privacyUrl)}`, 200, pageLook(info.theme, info.senderName ?? info.listName));
}
