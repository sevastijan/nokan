-- "Dziś" queue: every deal has a dated next step and a measurable first contact,
-- and a task waiting for a decision can be put off to a later day.
ALTER TABLE "crm_deals" ADD COLUMN "next_step" TEXT;
ALTER TABLE "crm_deals" ADD COLUMN "next_step_at" TIMESTAMPTZ(6);
ALTER TABLE "crm_deals" ADD COLUMN "first_contact_at" TIMESTAMPTZ(6);
ALTER TABLE "tasks" ADD COLUMN "snoozed_until" DATE;
CREATE INDEX "idx_crm_deals_next_step_at" ON "crm_deals"("next_step_at");
