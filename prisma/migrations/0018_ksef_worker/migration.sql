-- KSeF worker (NG-50, F3): sending state, retries and the stored XML/UPO of each invoice.
ALTER TABLE "invoices"
     ADD COLUMN "ksef_session_ref" TEXT,
     ADD COLUMN "ksef_attempts" INTEGER NOT NULL DEFAULT 0,
     ADD COLUMN "ksef_next_attempt_at" TIMESTAMPTZ(6),
     ADD COLUMN "ksef_sent_at" TIMESTAMPTZ(6),
     ADD COLUMN "ksef_accepted_at" TIMESTAMPTZ(6),
     ADD COLUMN "ksef_xml" TEXT,
     ADD COLUMN "ksef_upo" TEXT;

CREATE INDEX "invoices_ksef_due_idx" ON "invoices" ("ksef_status", "ksef_next_attempt_at");

-- VAT rates as FA(3) codes: "0" becomes "0 KR" (domestic 0%), "np" becomes "np II"
-- (services taxed where the EU buyer is, art. 100 ust. 1 pkt 4). Only the code changes, not
-- the meaning, so the immutability guard of issued lines is lifted for this update alone.
ALTER TABLE "invoice_lines" DROP CONSTRAINT "invoice_lines_vat_rate_check";
ALTER TABLE "invoice_lines" DISABLE TRIGGER invoice_lines_guard_issued;
UPDATE "invoice_lines" SET "vat_rate" = '0 KR' WHERE "vat_rate" = '0';
UPDATE "invoice_lines" SET "vat_rate" = 'np II' WHERE "vat_rate" = 'np';
ALTER TABLE "invoice_lines" ENABLE TRIGGER invoice_lines_guard_issued;
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_vat_rate_check"
     CHECK ("vat_rate" IN ('23', '8', '5', '0 KR', '0 WDT', '0 EX', 'zw', 'np I', 'np II', 'oo'));
