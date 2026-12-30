/**
 * Public privacy notice of Nokan, including the Outreach module's use of
 * Google user data (required by Google for the OAuth consent screen).
 * Served as a standalone page so it renders without the app shell or login.
 *
 * @module app/privacy/route
 */

export const dynamic = 'force-static';

const UPDATED = '8 grudnia 2026';

const BODY = `
<h1>Polityka prywatności Nokan</h1>
<p class="muted">Ostatnia aktualizacja: ${UPDATED}</p>

<h2>Administrator</h2>
<p>INTR Sp. z o.o., ul. Mariusza Zaruskiego 7, 30-698 Kraków, NIP 679-32-88-825, KRS 0001082529. Kontakt: <a href="mailto:hello@nokode.eu">hello@nokode.eu</a>.</p>

<h2>Jakie dane przetwarzamy</h2>
<ul>
<li>Dane konta: imię, nazwisko, adres e-mail, zdjęcie profilowe z logowania.</li>
<li>Treści, które użytkownicy dodają do Nokana: zadania, komentarze, dokumenty, wiadomości, dane CRM.</li>
<li>Dane techniczne potrzebne do działania i bezpieczeństwa usługi (logi, adres IP).</li>
</ul>

<h2>Moduł Mailing i dane z Google</h2>
<p>Uprawniony użytkownik może podłączyć do modułu Mailing skrzynkę Gmail. Nokan prosi wtedy o zakresy <code>gmail.send</code>, <code>gmail.readonly</code>, <code>openid</code> i <code>email</code> i używa ich wyłącznie do tego, aby:</p>
<ul>
<li>wysyłać z tej skrzynki wiadomości z kampanii, które użytkownik sam przygotował i uruchomił;</li>
<li>wykrywać odpowiedzi, automatyczne odpowiedzi i odbicia w wątkach tych wiadomości, aby zatrzymać kolejne maile do osoby, która odpisała lub której adres nie działa;</li>
<li>potwierdzić adres podłączonej skrzynki.</li>
</ul>
<p>Z wiadomości przychodzących zapisujemy tylko nagłówki potrzebne do dopasowania wątku, temat i krótki fragment treści. Token dostępu do skrzynki przechowujemy zaszyfrowany (AES-256-GCM). Danych z Gmaila nie sprzedajemy, nie używamy do reklam, nie przekazujemy podmiotom trzecim i nie używamy do trenowania modeli AI. Ludzie mają do nich dostęp tylko za zgodą użytkownika, gdy wymaga tego bezpieczeństwo lub prawo.</p>
<p>Wykorzystanie i przekazywanie informacji otrzymanych z interfejsów API Google jest zgodne z <a href="https://developers.google.com/terms/api-services-user-data-policy">Zasadami dotyczącymi danych użytkownika w usługach interfejsu API Google</a>, w tym z wymogami ograniczonego użytkowania (Limited Use).</p>
<p>Dostęp można w każdej chwili odebrać, odpinając skrzynkę w Nokanie albo na stronie <a href="https://myaccount.google.com/permissions">myaccount.google.com/permissions</a>. Po odpięciu usuwamy zapisany token.</p>

<h2>Odbiorcy wiadomości z modułu Mailing</h2>
<p>Dane osób, do których wysyłane są wiadomości (imię, nazwisko, adres e-mail, firma), pochodzą z CRM użytkownika. Każda wiadomość zawiera link do wypisu. Wypisany adres trafia na listę blokad i nie dostaje więcej wiadomości.</p>

<h2>Podstawa, okres przechowywania, prawa</h2>
<p>Dane przetwarzamy w celu świadczenia usługi (art. 6 ust. 1 lit. b RODO) oraz w prawnie uzasadnionym interesie (art. 6 ust. 1 lit. f RODO), przez czas korzystania z usługi i okres przedawnienia roszczeń. Przysługuje Ci prawo dostępu, sprostowania, usunięcia, ograniczenia przetwarzania, przenoszenia danych, sprzeciwu oraz skargi do Prezesa UODO.</p>
`;

/**
 * @returns The privacy notice as HTML.
 */
export function GET(): Response {
     const html = `<!DOCTYPE html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Polityka prywatności - Nokan</title>
<style>body{margin:0;font:16px/1.6 system-ui,-apple-system,sans-serif;background:#f6f6f4;color:#1a1a1a}main{max-width:760px;margin:0 auto;padding:48px 24px}h1{font-size:28px;margin:0 0 4px}h2{font-size:19px;margin:32px 0 8px}.muted{color:#666;margin:0 0 24px}a{color:inherit}code{background:#ecece8;padding:1px 4px;border-radius:4px}</style></head><body><main>${BODY}</main></body></html>`;
     return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}
