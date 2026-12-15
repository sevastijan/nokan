-- Invoicing (NG-50, F0): seller, numbering series, invoices, lines, advance links,
-- KSeF events; NIP and billing address on CRM companies. INTR only.

-- AlterTable
ALTER TABLE "crm_companies" ADD COLUMN     "billing_address" TEXT,
ADD COLUMN     "billing_country" TEXT NOT NULL DEFAULT 'PL',
ADD COLUMN     "nip" TEXT;

-- CreateTable
CREATE TABLE "invoice_sellers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "nip" TEXT NOT NULL,
    "address_line1" TEXT NOT NULL,
    "address_line2" TEXT,
    "country_code" TEXT NOT NULL DEFAULT 'PL',
    "email" TEXT,
    "phone" TEXT,
    "bank_account" TEXT,
    "bank_name" TEXT,
    "default_payment_days" INTEGER NOT NULL DEFAULT 14,
    "ksef_env" TEXT NOT NULL DEFAULT 'test',
    "ksef_token_enc" TEXT,
    "ksef_token_set_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoice_sellers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_series" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "seller_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "pattern" TEXT NOT NULL,
    "reset_period" TEXT NOT NULL DEFAULT 'year',
    "current_period" TEXT,
    "next_number" INTEGER NOT NULL DEFAULT 1,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoice_series_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoices" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "seller_id" UUID NOT NULL,
    "series_id" UUID,
    "kind" TEXT NOT NULL DEFAULT 'VAT',
    "number" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "issue_date" DATE,
    "sale_date" DATE,
    "due_date" DATE,
    "payment_method" TEXT NOT NULL DEFAULT 'transfer',
    "currency" TEXT NOT NULL DEFAULT 'PLN',
    "exchange_rate" DECIMAL(12,6),
    "exchange_rate_date" DATE,
    "exchange_rate_table" TEXT,
    "buyer_name" TEXT NOT NULL,
    "buyer_nip" TEXT,
    "buyer_address_line1" TEXT,
    "buyer_address_line2" TEXT,
    "buyer_country" TEXT NOT NULL DEFAULT 'PL',
    "buyer_email" TEXT,
    "buyer_is_company" BOOLEAN NOT NULL DEFAULT true,
    "crm_company_id" UUID,
    "deal_id" UUID,
    "net_total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "vat_total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "gross_total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "corrects_id" UUID,
    "correction_reason" TEXT,
    "notes" TEXT,
    "source" TEXT NOT NULL DEFAULT 'nokan',
    "external_ref" TEXT,
    "idempotency_key" TEXT,
    "ksef_status" TEXT NOT NULL DEFAULT 'none',
    "ksef_number" TEXT,
    "ksef_ref" TEXT,
    "ksef_error" TEXT,
    "xml_sha256" TEXT,
    "xml_path" TEXT,
    "upo_path" TEXT,
    "pdf_path" TEXT,
    "issued_at" TIMESTAMPTZ(6),
    "issued_by" UUID,
    "paid_at" TIMESTAMPTZ(6),
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_lines" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "invoice_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "quantity" DECIMAL(14,4) NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'szt.',
    "unit_net" DECIMAL(14,4) NOT NULL,
    "vat_rate" TEXT NOT NULL,
    "net" DECIMAL(14,2) NOT NULL,
    "vat" DECIMAL(14,2) NOT NULL,
    "gross" DECIMAL(14,2) NOT NULL,
    "pkwiu" TEXT,
    "gtu" TEXT,

    CONSTRAINT "invoice_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_advance_links" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "final_invoice_id" UUID NOT NULL,
    "advance_invoice_id" UUID NOT NULL,
    "amount_gross" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "invoice_advance_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ksef_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "invoice_id" UUID,
    "operation" TEXT NOT NULL,
    "reference" TEXT,
    "status_code" INTEGER,
    "message" TEXT,
    "payload" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ksef_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "invoice_sellers_nip_key" ON "invoice_sellers"("nip");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_series_seller_id_name_key" ON "invoice_series"("seller_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_idempotency_key_key" ON "invoices"("idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_ksef_number_key" ON "invoices"("ksef_number");

-- CreateIndex
CREATE INDEX "invoices_status_idx" ON "invoices"("status");

-- CreateIndex
CREATE INDEX "invoices_ksef_status_idx" ON "invoices"("ksef_status");

-- CreateIndex
CREATE INDEX "invoices_crm_company_id_idx" ON "invoices"("crm_company_id");

-- CreateIndex
CREATE INDEX "invoices_external_ref_idx" ON "invoices"("external_ref");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_seller_id_number_key" ON "invoices"("seller_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_lines_invoice_id_position_key" ON "invoice_lines"("invoice_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_advance_links_final_invoice_id_advance_invoice_id_key" ON "invoice_advance_links"("final_invoice_id", "advance_invoice_id");

-- CreateIndex
CREATE INDEX "ksef_events_invoice_id_idx" ON "ksef_events"("invoice_id");

-- AddForeignKey
ALTER TABLE "invoice_series" ADD CONSTRAINT "invoice_series_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "invoice_sellers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "invoice_sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_series_id_fkey" FOREIGN KEY ("series_id") REFERENCES "invoice_series"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_crm_company_id_fkey" FOREIGN KEY ("crm_company_id") REFERENCES "crm_companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_deal_id_fkey" FOREIGN KEY ("deal_id") REFERENCES "crm_deals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_corrects_id_fkey" FOREIGN KEY ("corrects_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_advance_links" ADD CONSTRAINT "invoice_advance_links_final_invoice_id_fkey" FOREIGN KEY ("final_invoice_id") REFERENCES "invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_advance_links" ADD CONSTRAINT "invoice_advance_links_advance_invoice_id_fkey" FOREIGN KEY ("advance_invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ksef_events" ADD CONSTRAINT "ksef_events_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Allowed values
ALTER TABLE "invoice_sellers" ADD CONSTRAINT "invoice_sellers_ksef_env_check" CHECK ("ksef_env" IN ('test', 'demo', 'prod'));
ALTER TABLE "invoice_series" ADD CONSTRAINT "invoice_series_kind_check" CHECK ("kind" IN ('VAT', 'ZAL', 'ROZ', 'KOR'));
ALTER TABLE "invoice_series" ADD CONSTRAINT "invoice_series_reset_check" CHECK ("reset_period" IN ('year', 'month', 'never'));
ALTER TABLE "invoice_series" ADD CONSTRAINT "invoice_series_next_check" CHECK ("next_number" >= 1);
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_kind_check" CHECK ("kind" IN ('VAT', 'ZAL', 'ROZ', 'KOR'));
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_status_check" CHECK ("status" IN ('draft', 'issued', 'paid', 'cancelled'));
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_ksef_status_check" CHECK ("ksef_status" IN ('none', 'pending', 'sent', 'accepted', 'rejected', 'error'));
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_number_check" CHECK ("status" = 'draft' OR "number" IS NOT NULL);
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_vat_rate_check" CHECK ("vat_rate" IN ('23', '8', '5', '0', 'zw', 'np', 'oo'));

-- At most one default series per seller and kind
CREATE UNIQUE INDEX "invoice_series_default_key" ON "invoice_series" ("seller_id", "kind") WHERE "is_default";

-- An issued invoice is immutable: only its status, payment, KSeF state and stored files may change,
-- and it cannot be deleted. A change of content is a correction invoice.
CREATE FUNCTION invoices_guard_issued() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
     IF TG_OP = 'DELETE' THEN
          IF OLD.status <> 'draft' THEN
               RAISE EXCEPTION 'invoice % is issued and cannot be deleted', OLD.id USING ERRCODE = 'check_violation';
          END IF;
          RETURN OLD;
     END IF;
     IF OLD.status <> 'draft' AND (
          NEW.seller_id, NEW.series_id, NEW.kind, NEW.number, NEW.issue_date, NEW.sale_date, NEW.due_date,
          NEW.payment_method, NEW.currency, NEW.exchange_rate, NEW.exchange_rate_date, NEW.buyer_name, NEW.buyer_nip,
          NEW.buyer_address_line1, NEW.buyer_address_line2, NEW.buyer_country, NEW.buyer_is_company,
          NEW.net_total, NEW.vat_total, NEW.gross_total, NEW.corrects_id, NEW.issued_at
     ) IS DISTINCT FROM (
          OLD.seller_id, OLD.series_id, OLD.kind, OLD.number, OLD.issue_date, OLD.sale_date, OLD.due_date,
          OLD.payment_method, OLD.currency, OLD.exchange_rate, OLD.exchange_rate_date, OLD.buyer_name, OLD.buyer_nip,
          OLD.buyer_address_line1, OLD.buyer_address_line2, OLD.buyer_country, OLD.buyer_is_company,
          OLD.net_total, OLD.vat_total, OLD.gross_total, OLD.corrects_id, OLD.issued_at
     ) THEN
          RAISE EXCEPTION 'invoice % is issued and cannot be changed', OLD.id USING ERRCODE = 'check_violation';
     END IF;
     IF OLD.status <> 'draft' AND NEW.status = 'draft' THEN
          RAISE EXCEPTION 'invoice % is issued and cannot go back to draft', OLD.id USING ERRCODE = 'check_violation';
     END IF;
     RETURN NEW;
END $$;

CREATE TRIGGER invoices_guard_issued BEFORE UPDATE OR DELETE ON "invoices"
     FOR EACH ROW EXECUTE FUNCTION invoices_guard_issued();

-- Lines of an issued invoice cannot change either (a cascade from deleting a draft is fine).
CREATE FUNCTION invoice_lines_guard_issued() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
     parent_status TEXT;
BEGIN
     SELECT status INTO parent_status FROM invoices WHERE id = COALESCE(NEW.invoice_id, OLD.invoice_id);
     IF parent_status IS NOT NULL AND parent_status <> 'draft' THEN
          RAISE EXCEPTION 'lines of issued invoice % cannot be changed', COALESCE(NEW.invoice_id, OLD.invoice_id) USING ERRCODE = 'check_violation';
     END IF;
     RETURN COALESCE(NEW, OLD);
END $$;

CREATE TRIGGER invoice_lines_guard_issued BEFORE INSERT OR UPDATE OR DELETE ON "invoice_lines"
     FOR EACH ROW EXECUTE FUNCTION invoice_lines_guard_issued();
