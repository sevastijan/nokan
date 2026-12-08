-- Outreach (cold mailing) module, NG-85. One space per product with its own
-- members, mailboxes, sequences, suppression list and audit log; consent status
-- on CRM contacts for art. 398 of the Polish electronic communications law.
-- AlterTable
ALTER TABLE "crm_contacts" ADD COLUMN     "consent_at" TIMESTAMPTZ(6),
ADD COLUMN     "consent_source" TEXT,
ADD COLUMN     "consent_status" TEXT NOT NULL DEFAULT 'none';

-- CreateTable
CREATE TABLE "outreach_workspaces" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "privacy_url" TEXT,
    "legal_footer" TEXT,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outreach_workspaces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outreach_members" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outreach_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outreach_mailboxes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "display_name" TEXT,
    "credentials" TEXT,
    "daily_limit" INTEGER NOT NULL DEFAULT 30,
    "window_start_hour" INTEGER NOT NULL DEFAULT 8,
    "window_end_hour" INTEGER NOT NULL DEFAULT 16,
    "timezone" TEXT NOT NULL DEFAULT 'Europe/Warsaw',
    "signature" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "status_reason" TEXT,
    "sync_cursor" TEXT,
    "last_synced_at" TIMESTAMPTZ(6),
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outreach_mailboxes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outreach_sequences" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'consent_request',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "min_gap_seconds" INTEGER NOT NULL DEFAULT 120,
    "max_gap_seconds" INTEGER NOT NULL DEFAULT 480,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outreach_sequences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outreach_sequence_mailboxes" (
    "sequence_id" UUID NOT NULL,
    "mailbox_id" UUID NOT NULL,

    CONSTRAINT "outreach_sequence_mailboxes_pkey" PRIMARY KEY ("sequence_id","mailbox_id")
);

-- CreateTable
CREATE TABLE "outreach_steps" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "sequence_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "delay_days" INTEGER NOT NULL DEFAULT 0,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'new_thread',

    CONSTRAINT "outreach_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outreach_enrollments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "sequence_id" UUID NOT NULL,
    "contact_id" UUID NOT NULL,
    "deal_id" UUID,
    "mailbox_id" UUID,
    "variables" JSONB NOT NULL DEFAULT '{}',
    "status" TEXT NOT NULL DEFAULT 'active',
    "next_step" INTEGER NOT NULL DEFAULT 0,
    "next_send_at" TIMESTAMPTZ(6),
    "thread_id" TEXT,
    "last_error" TEXT,
    "enrolled_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outreach_enrollments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outreach_messages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "enrollment_id" UUID NOT NULL,
    "step_id" UUID,
    "mailbox_id" UUID,
    "direction" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'step',
    "provider_message_id" TEXT,
    "thread_id" TEXT,
    "rfc_message_id" TEXT,
    "subject" TEXT,
    "snippet" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outreach_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outreach_suppressions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID,
    "value" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'email',
    "reason" TEXT NOT NULL,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outreach_suppressions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outreach_audit_log" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "workspace_id" UUID NOT NULL,
    "user_id" UUID,
    "action" TEXT NOT NULL,
    "details" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outreach_audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "outreach_workspaces_slug_key" ON "outreach_workspaces"("slug");

-- CreateIndex
CREATE INDEX "idx_outreach_members_user" ON "outreach_members"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "outreach_members_workspace_id_user_id_key" ON "outreach_members"("workspace_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "outreach_mailboxes_workspace_id_email_key" ON "outreach_mailboxes"("workspace_id", "email");

-- CreateIndex
CREATE INDEX "idx_outreach_sequences_workspace" ON "outreach_sequences"("workspace_id");

-- CreateIndex
CREATE UNIQUE INDEX "outreach_steps_sequence_id_position_key" ON "outreach_steps"("sequence_id", "position");

-- CreateIndex
CREATE INDEX "idx_outreach_enrollments_due" ON "outreach_enrollments"("status", "next_send_at");

-- CreateIndex
CREATE UNIQUE INDEX "outreach_enrollments_sequence_id_contact_id_key" ON "outreach_enrollments"("sequence_id", "contact_id");

-- CreateIndex
CREATE INDEX "idx_outreach_messages_enrollment" ON "outreach_messages"("enrollment_id");

-- CreateIndex
CREATE INDEX "idx_outreach_messages_thread" ON "outreach_messages"("thread_id");

-- CreateIndex
CREATE INDEX "idx_outreach_messages_mailbox_day" ON "outreach_messages"("mailbox_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_outreach_suppressions_value" ON "outreach_suppressions"("value");

-- CreateIndex
CREATE INDEX "idx_outreach_audit_workspace" ON "outreach_audit_log"("workspace_id", "created_at");

-- AddForeignKey
ALTER TABLE "outreach_members" ADD CONSTRAINT "outreach_members_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "outreach_workspaces"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "outreach_members" ADD CONSTRAINT "outreach_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "outreach_mailboxes" ADD CONSTRAINT "outreach_mailboxes_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "outreach_workspaces"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "outreach_sequences" ADD CONSTRAINT "outreach_sequences_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "outreach_workspaces"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "outreach_sequence_mailboxes" ADD CONSTRAINT "outreach_sequence_mailboxes_sequence_id_fkey" FOREIGN KEY ("sequence_id") REFERENCES "outreach_sequences"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "outreach_sequence_mailboxes" ADD CONSTRAINT "outreach_sequence_mailboxes_mailbox_id_fkey" FOREIGN KEY ("mailbox_id") REFERENCES "outreach_mailboxes"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "outreach_steps" ADD CONSTRAINT "outreach_steps_sequence_id_fkey" FOREIGN KEY ("sequence_id") REFERENCES "outreach_sequences"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "outreach_enrollments" ADD CONSTRAINT "outreach_enrollments_sequence_id_fkey" FOREIGN KEY ("sequence_id") REFERENCES "outreach_sequences"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "outreach_enrollments" ADD CONSTRAINT "outreach_enrollments_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "crm_contacts"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "outreach_enrollments" ADD CONSTRAINT "outreach_enrollments_deal_id_fkey" FOREIGN KEY ("deal_id") REFERENCES "crm_deals"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "outreach_enrollments" ADD CONSTRAINT "outreach_enrollments_mailbox_id_fkey" FOREIGN KEY ("mailbox_id") REFERENCES "outreach_mailboxes"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "outreach_messages" ADD CONSTRAINT "outreach_messages_enrollment_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "outreach_enrollments"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "outreach_messages" ADD CONSTRAINT "outreach_messages_step_id_fkey" FOREIGN KEY ("step_id") REFERENCES "outreach_steps"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "outreach_messages" ADD CONSTRAINT "outreach_messages_mailbox_id_fkey" FOREIGN KEY ("mailbox_id") REFERENCES "outreach_mailboxes"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "outreach_suppressions" ADD CONSTRAINT "outreach_suppressions_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "outreach_workspaces"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "outreach_audit_log" ADD CONSTRAINT "outreach_audit_log_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "outreach_workspaces"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "outreach_audit_log" ADD CONSTRAINT "outreach_audit_log_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION;


-- Allowed values (kept in the database so every writer obeys them)
ALTER TABLE "crm_contacts" ADD CONSTRAINT "crm_contacts_consent_status_check" CHECK ("consent_status" IN ('none', 'asked', 'granted', 'refused'));
ALTER TABLE "outreach_members" ADD CONSTRAINT "outreach_members_role_check" CHECK ("role" IN ('admin', 'sender', 'viewer'));
ALTER TABLE "outreach_mailboxes" ADD CONSTRAINT "outreach_mailboxes_provider_check" CHECK ("provider" IN ('gmail', 'smtp'));
ALTER TABLE "outreach_mailboxes" ADD CONSTRAINT "outreach_mailboxes_status_check" CHECK ("status" IN ('active', 'paused', 'error', 'disconnected'));
ALTER TABLE "outreach_mailboxes" ADD CONSTRAINT "outreach_mailboxes_limits_check" CHECK ("daily_limit" BETWEEN 1 AND 2000 AND "window_start_hour" BETWEEN 0 AND 23 AND "window_end_hour" BETWEEN 1 AND 24 AND "window_start_hour" < "window_end_hour");
ALTER TABLE "outreach_sequences" ADD CONSTRAINT "outreach_sequences_kind_check" CHECK ("kind" IN ('consent_request', 'offer'));
ALTER TABLE "outreach_sequences" ADD CONSTRAINT "outreach_sequences_status_check" CHECK ("status" IN ('draft', 'active', 'paused', 'archived'));
ALTER TABLE "outreach_sequences" ADD CONSTRAINT "outreach_sequences_gap_check" CHECK ("min_gap_seconds" >= 0 AND "max_gap_seconds" >= "min_gap_seconds");
ALTER TABLE "outreach_steps" ADD CONSTRAINT "outreach_steps_mode_check" CHECK ("mode" IN ('new_thread', 'reply'));
ALTER TABLE "outreach_steps" ADD CONSTRAINT "outreach_steps_delay_check" CHECK ("delay_days" >= 0 AND "position" >= 0);
ALTER TABLE "outreach_enrollments" ADD CONSTRAINT "outreach_enrollments_status_check" CHECK ("status" IN ('active', 'replied', 'bounced', 'unsubscribed', 'finished', 'paused', 'failed'));
ALTER TABLE "outreach_messages" ADD CONSTRAINT "outreach_messages_direction_check" CHECK ("direction" IN ('out', 'in'));
ALTER TABLE "outreach_messages" ADD CONSTRAINT "outreach_messages_kind_check" CHECK ("kind" IN ('step', 'reply', 'auto_reply', 'bounce'));
ALTER TABLE "outreach_suppressions" ADD CONSTRAINT "outreach_suppressions_kind_check" CHECK ("kind" IN ('email', 'domain'));
ALTER TABLE "outreach_suppressions" ADD CONSTRAINT "outreach_suppressions_reason_check" CHECK ("reason" IN ('unsubscribed', 'refused', 'bounced', 'manual'));
ALTER TABLE "outreach_suppressions" ADD CONSTRAINT "outreach_suppressions_value_check" CHECK ("value" = lower("value"));

-- One entry per address or domain per space; NULL workspace = global list
CREATE UNIQUE INDEX "outreach_suppressions_unique" ON "outreach_suppressions" (COALESCE("workspace_id", '00000000-0000-0000-0000-000000000000'::uuid), "value");
