-- Automatic e-mail and SMS to new leads of a funnel, with their delivery status.
-- CreateTable
CREATE TABLE "lead_scenarios" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "source_prefix" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "activated_at" TIMESTAMPTZ(6),
    "mail_delay_min" INTEGER NOT NULL DEFAULT 2,
    "mail_from_name" TEXT,
    "mail_from" TEXT NOT NULL,
    "mail_reply_to" TEXT,
    "mail_subject" TEXT NOT NULL,
    "mail_body" TEXT NOT NULL,
    "mail_color" TEXT,
    "mail_key" TEXT,
    "mail_problem" TEXT,
    "sms_delay_min" INTEGER NOT NULL DEFAULT 10,
    "sms_sender" TEXT,
    "sms_body" TEXT NOT NULL,
    "sms_from_hour" INTEGER NOT NULL DEFAULT 8,
    "sms_to_hour" INTEGER NOT NULL DEFAULT 20,
    "sms_key" TEXT,
    "sms_problem" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lead_scenarios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lead_messages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "scenario_id" UUID NOT NULL,
    "deal_id" UUID NOT NULL,
    "channel" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'planned',
    "due_at" TIMESTAMPTZ(6) NOT NULL,
    "recipient" TEXT,
    "subject" TEXT,
    "body" TEXT,
    "provider_id" TEXT,
    "reason" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "round" INTEGER NOT NULL DEFAULT 0,
    "claimed_at" TIMESTAMPTZ(6),
    "sent_at" TIMESTAMPTZ(6),
    "delivered_at" TIMESTAMPTZ(6),
    "opened_at" TIMESTAMPTZ(6),
    "last_opened_at" TIMESTAMPTZ(6),
    "open_count" INTEGER NOT NULL DEFAULT 0,
    "checked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lead_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_lead_messages_deal" ON "lead_messages"("deal_id");

-- CreateIndex
CREATE INDEX "idx_lead_messages_status_due" ON "lead_messages"("status", "due_at");

-- CreateIndex
CREATE UNIQUE INDEX "lead_messages_scenario_id_deal_id_channel_key" ON "lead_messages"("scenario_id", "deal_id", "channel");

-- AddForeignKey
ALTER TABLE "lead_messages" ADD CONSTRAINT "lead_messages_scenario_id_fkey" FOREIGN KEY ("scenario_id") REFERENCES "lead_scenarios"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "lead_messages" ADD CONSTRAINT "lead_messages_deal_id_fkey" FOREIGN KEY ("deal_id") REFERENCES "crm_deals"("id") ON DELETE CASCADE ON UPDATE NO ACTION;


-- First funnel: leads from the FrostBase form on Facebook. Off until its keys are saved.
INSERT INTO "lead_scenarios" ("name", "source_prefix", "mail_from_name", "mail_from", "mail_reply_to", "mail_subject", "mail_body", "mail_color", "sms_sender", "sms_body") VALUES (
  'FrostBase: reklama na Facebooku',
  'Reklama na Facebooku - FrostBase',
  'Sebastian z FrostBase',
  'kontakt@frostbase.pl',
  'kontakt@frostbase.pl',
  'FrostBase: informacje po Twoim zgłoszeniu',
  $mail$Cześć,

dzięki za zgłoszenie z Facebooka. Przesyłam informacje o FrostBase, programie dla firm, które montują i serwisują klimatyzację.

**Co w nim zrobisz:**

- dobierzesz urządzenia do metrażu i wyślesz ofertę z logo swojej firmy, w kilku wariantach cenowych
- znajdziesz modele z hurtowni razem z parametrami i cenami
- rozplanujesz montaże i serwisy, a ekipa zobaczy je w telefonie
- zapiszesz protokoły, zdjęcia i ewidencję F-GAZ przy urządzeniu klienta

Sami na nim pracujemy w Centrum Automatyki, naszej firmie montażowej w Krakowie.

**Chcesz zobaczyć go na żywo?** Umów się ze mną na godzinę online, także wieczorem albo w sobotę.

[Wybierz termin](https://frostbase.pl/spotkanie?utm_source=nokan&utm_medium=email&utm_campaign=lead-facebook)

**Wolisz sprawdzić sam?** Załóż konto. Masz 7 dni za darmo, bez podawania karty.

[Załóż konto](https://crm.frostbase.pl/register?utm_source=nokan&utm_medium=email&utm_campaign=lead-facebook)

{{#nowy}}Postaram się też zadzwonić w ciągu kilku dni. {{/nowy}}Jeśli masz pytanie, po prostu odpisz na tego maila.

Sebastian Ślęczka
FrostBase$mail$,
  '#0a0a0b',
  'FrostBase',
  $sms$Cześć, tu Sebastian, autor FrostBase. Dzięki za zostawienie kontaktu. {{#mail}}Wysłałem Ci maila z informacjami, zajrzyj też do spamu. {{/mail}}Możesz umówić się ze mną: frostbase.pl/spotkanie albo od razu założyć konto: crm.frostbase.pl/register{{#nowy}} Postaram się zadzwonić w ciągu kilku dni.{{/nowy}}$sms$
);
