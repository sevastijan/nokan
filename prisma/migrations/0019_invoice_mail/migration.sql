-- Invoice e-mail to the buyer (NG-50, F2 part 3). Not guarded by invoices_guard_issued,
-- so issued invoices can record the send.
ALTER TABLE "invoices" ADD COLUMN "mailed_at" TIMESTAMPTZ(6);
ALTER TABLE "invoices" ADD COLUMN "mailed_to" TEXT;
ALTER TABLE "invoices" ADD COLUMN "mail_error" TEXT;
