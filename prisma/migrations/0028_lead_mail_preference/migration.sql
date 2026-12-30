-- Every owner can switch off the e-mails about new CRM leads
ALTER TABLE "notification_preferences" ADD COLUMN "email_new_lead" BOOLEAN DEFAULT true;

-- One person owns two accounts and got every lead twice; the leads stay on seb@nokode.eu
INSERT INTO "notification_preferences" ("user_id", "email_new_lead")
SELECT "id", false FROM "users" WHERE "email" = 'biuro@centrumautomatyki.com.pl'
ON CONFLICT ("user_id") DO UPDATE SET "email_new_lead" = false, "updated_at" = now();
