-- Look of the automatic e-mail: header band with brand, headline and picture, footer under the card
ALTER TABLE "lead_scenarios"
  ADD COLUMN "mail_brand" TEXT,
  ADD COLUMN "mail_logo_url" TEXT,
  ADD COLUMN "mail_heading" TEXT,
  ADD COLUMN "mail_image_url" TEXT,
  ADD COLUMN "mail_footer" TEXT;

UPDATE "lead_scenarios" SET
  "mail_color" = '#3563f5',
  "mail_brand" = 'FrostBase',
  "mail_logo_url" = 'https://crm.frostbase.pl/email-signet.png',
  "mail_heading" = 'Od pomiaru do wysłanej oferty w czterech krokach.',
  "mail_image_url" = 'https://nokan.nkdlab.space/mail/frostbase-kreator.jpg',
  "mail_footer" = $foot$Piszemy w odpowiedzi na zgłoszenie z reklamy FrostBase na Facebooku.
[Prywatność](https://frostbase.pl/polityka-prywatnosci)
INTR Sp. z o.o., ul. Mariusza Zaruskiego 7, 30-698 Kraków, NIP 679-32-88-825$foot$
WHERE "source_prefix" = 'Reklama na Facebooku - FrostBase';

-- The text changes only when nobody has edited it since 0026
UPDATE "lead_scenarios" SET "mail_body" = $mail$Cześć,

dzięki za zostawienie kontaktu. Przesyłam informacje o FrostBase, programie dla firm, które montują i serwisują klimatyzację. Tak robisz w nim wycenę:

1. **Klient.** Dane, adres i pokoje z metrażem.
2. **Instalacja.** Metry rur, przewierty i sposób montażu.
3. **Kalkulacja.** Moc dla każdego pokoju liczy się z metrażu.
4. **Urządzenia.** Dobór z katalogu, ceny z Twojego cennika.

Klient dostaje ofertę jako stronę, a Ty widzisz, kiedy ją otworzył. Potem w tym samym miejscu planujesz montaż, robisz protokół i prowadzisz ewidencję F-GAZ.

Sami na nim pracujemy w Centrum Automatyki, naszej firmie montażowej w Krakowie. Pokażę Ci go na żywo, online, także wieczorem albo w sobotę.

[Umów się ze mną](https://frostbase.pl/spotkanie?utm_source=nokan&utm_medium=email&utm_campaign=lead-facebook)

Wolisz najpierw wypróbować? Masz 7 dni za darmo, bez podawania karty.

[Załóż konto](https://crm.frostbase.pl/register?utm_source=nokan&utm_medium=email&utm_campaign=lead-facebook)

{{#nowy}}Postaram się też zadzwonić w ciągu kilku dni. {{/nowy}}Jeśli masz pytanie, po prostu odpisz na tego maila.

---

**Sebastian Ślęczka**
FrostBase, Centrum Automatyki$mail$
WHERE "source_prefix" = 'Reklama na Facebooku - FrostBase' AND "mail_body" = $old$Cześć,

dzięki za zgłoszenie z Facebooka. Przesyłam informacje o FrostBase, programie dla firm, które montują i serwisują klimatyzację.

**Co w nim zrobisz:**

- dobierzesz urządzenia do metrażu i wyślesz ofertę z logo swojej firmy, w kilku wariantach cenowych
- znajdziesz modele z hurtowni razem z parametrami i cenami
- rozplanujesz montaże i serwisy, a ekipa zobaczy je w telefonie
- zapiszesz protokoły, zdjęcia i ewidencję F-GAZ przy urządzeniu klienta

Sami na nim pracujemy w Centrum Automatyki, naszej firmie montażowej w Krakowie.

**Chcesz zobaczyć go na żywo?** Umów się ze mną na godzinę online, także wieczorem albo w sobotę.

[Wybierz termin](https://frostbase.pl/spotkanie?utm_source=nokan&utm_medium=email&utm_campaign=lead-facebook)

**Wolisz najpierw wypróbować?** Załóż konto. Masz 7 dni za darmo, bez podawania karty.

[Załóż konto](https://crm.frostbase.pl/register?utm_source=nokan&utm_medium=email&utm_campaign=lead-facebook)

{{#nowy}}Postaram się też zadzwonić w ciągu kilku dni. {{/nowy}}Jeśli masz pytanie, po prostu odpisz na tego maila.

Sebastian Ślęczka
FrostBase$old$;
