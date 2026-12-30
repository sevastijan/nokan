-- Newsletter issues can pick one of the mail layouts and carry its fields
-- (NG-114). Both columns are empty for existing issues, which keep the plain
-- frame they had.
ALTER TABLE "newsletter_issues" ADD COLUMN "template" TEXT;
ALTER TABLE "newsletter_issues" ADD COLUMN "content" JSONB;
