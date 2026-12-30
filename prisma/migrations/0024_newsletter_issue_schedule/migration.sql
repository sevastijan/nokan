-- A newsletter issue can be planned for a date and hour (status "scheduled",
-- scheduled_at) and can go to contacts who agreed in a campaign of the space
-- (NG-116). audience: list | consents | both. Existing issues keep going to
-- their list, as before.
ALTER TABLE "newsletter_issues" ADD COLUMN "scheduled_at" TIMESTAMPTZ(6);
ALTER TABLE "newsletter_issues" ADD COLUMN "audience" TEXT NOT NULL DEFAULT 'list';
ALTER TABLE "newsletter_issues" ADD CONSTRAINT "newsletter_issues_audience_check" CHECK ("audience" IN ('list', 'consents', 'both'));

-- "scheduled" joins the statuses of an issue, and a planned issue always has its hour.
ALTER TABLE "newsletter_issues" DROP CONSTRAINT "newsletter_issues_status_check";
ALTER TABLE "newsletter_issues" ADD CONSTRAINT "newsletter_issues_status_check" CHECK ("status" IN ('draft', 'scheduled', 'sending', 'sent', 'failed'));
ALTER TABLE "newsletter_issues" ADD CONSTRAINT "newsletter_issues_scheduled_check" CHECK ("status" <> 'scheduled' OR "scheduled_at" IS NOT NULL);

-- A contact who agreed in a campaign joins the list with its own source.
ALTER TABLE "newsletter_subscribers" DROP CONSTRAINT "newsletter_subscribers_source_check";
ALTER TABLE "newsletter_subscribers" ADD CONSTRAINT "newsletter_subscribers_source_check" CHECK ("source" IN ('form', 'import', 'manual', 'campaign_consent'));
