-- Newsletter lists (NG-93..96): lists per outreach space, subscribers with
-- double opt-in and consent record, issues sent through Resend, one delivery row
-- per subscriber for stats and bounce handling.
-- AlterTable
ALTER TABLE "outreach_workspaces" ADD COLUMN     "newsletter_resend_key" TEXT,
ADD COLUMN     "newsletter_webhook_secret" TEXT;

-- CreateTable
CREATE TABLE "newsletter_lists" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "from_name" TEXT,
    "from_email" TEXT,
    "reply_to" TEXT,
    "public_key" TEXT NOT NULL,
    "allowed_origins" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "confirm_redirect_url" TEXT,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "newsletter_lists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "newsletter_subscribers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "list_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "source" TEXT NOT NULL,
    "consent_text" TEXT,
    "consent_at" TIMESTAMPTZ(6),
    "confirmed_at" TIMESTAMPTZ(6),
    "confirm_sent_at" TIMESTAMPTZ(6),
    "unsubscribed_at" TIMESTAMPTZ(6),
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "newsletter_subscribers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "newsletter_issues" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "list_id" UUID NOT NULL,
    "subject" TEXT NOT NULL,
    "preheader" TEXT,
    "body" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "last_error" TEXT,
    "sent_at" TIMESTAMPTZ(6),
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "newsletter_issues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "newsletter_deliveries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "issue_id" UUID NOT NULL,
    "subscriber_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "provider_message_id" TEXT,
    "error" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "newsletter_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "newsletter_lists_public_key_key" ON "newsletter_lists"("public_key");

-- CreateIndex
CREATE UNIQUE INDEX "newsletter_lists_workspace_id_name_key" ON "newsletter_lists"("workspace_id", "name");

-- CreateIndex
CREATE INDEX "idx_newsletter_subscribers_status" ON "newsletter_subscribers"("list_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "newsletter_subscribers_list_id_email_key" ON "newsletter_subscribers"("list_id", "email");

-- CreateIndex
CREATE INDEX "idx_newsletter_issues_list" ON "newsletter_issues"("list_id");

-- CreateIndex
CREATE INDEX "idx_newsletter_deliveries_provider" ON "newsletter_deliveries"("provider_message_id");

-- CreateIndex
CREATE UNIQUE INDEX "newsletter_deliveries_issue_id_subscriber_id_key" ON "newsletter_deliveries"("issue_id", "subscriber_id");

-- AddForeignKey
ALTER TABLE "newsletter_lists" ADD CONSTRAINT "newsletter_lists_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "outreach_workspaces"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "newsletter_subscribers" ADD CONSTRAINT "newsletter_subscribers_list_id_fkey" FOREIGN KEY ("list_id") REFERENCES "newsletter_lists"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "newsletter_issues" ADD CONSTRAINT "newsletter_issues_list_id_fkey" FOREIGN KEY ("list_id") REFERENCES "newsletter_lists"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "newsletter_deliveries" ADD CONSTRAINT "newsletter_deliveries_issue_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "newsletter_issues"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "newsletter_deliveries" ADD CONSTRAINT "newsletter_deliveries_subscriber_id_fkey" FOREIGN KEY ("subscriber_id") REFERENCES "newsletter_subscribers"("id") ON DELETE CASCADE ON UPDATE NO ACTION;


-- Allowed values and lower-case addresses
ALTER TABLE "newsletter_subscribers" ADD CONSTRAINT "newsletter_subscribers_status_check" CHECK ("status" IN ('pending', 'subscribed', 'unsubscribed', 'bounced', 'complained'));
ALTER TABLE "newsletter_subscribers" ADD CONSTRAINT "newsletter_subscribers_source_check" CHECK ("source" IN ('form', 'import', 'manual'));
ALTER TABLE "newsletter_subscribers" ADD CONSTRAINT "newsletter_subscribers_email_check" CHECK ("email" = lower("email"));
ALTER TABLE "newsletter_issues" ADD CONSTRAINT "newsletter_issues_status_check" CHECK ("status" IN ('draft', 'sending', 'sent', 'failed'));
ALTER TABLE "newsletter_deliveries" ADD CONSTRAINT "newsletter_deliveries_status_check" CHECK ("status" IN ('queued', 'sent', 'delivered', 'bounced', 'complained', 'failed'));
