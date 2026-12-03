-- Baseline: the Nokan schema as it ran on Supabase (PostgreSQL 15.8) on 2026-12-03,
-- without the Supabase-only parts (RLS policies, realtime publication, PostgREST hooks).
-- Extracted from the production catalog (pg_catalog), not from the old SQL files,
-- because the original tables were created by hand in Supabase Studio.
-- On the production cutover this migration is marked as applied
-- (prisma migrate resolve --applied 0001_baseline) before the data is loaded.

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp" SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto SCHEMA extensions;
SET search_path = public, extensions;

CREATE TYPE user_role AS ENUM ('OWNER', 'PROJECT_MANAGER', 'MEMBER', 'CLIENT');

CREATE TABLE app_settings (
  "key" text NOT NULL,
  "value" text NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT app_settings_pkey PRIMARY KEY (key)
);

CREATE TABLE board_api_tokens (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "board_id" uuid NOT NULL,
  "token_hash" character varying(64) NOT NULL,
  "token_prefix" character varying(16) NOT NULL,
  "name" character varying(255),
  "permissions" jsonb NOT NULL DEFAULT '{"read": true, "write": false, "delete": false}'::jsonb,
  "created_by" uuid,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "last_used_at" timestamp with time zone,
  "expires_at" timestamp with time zone,
  "is_active" boolean DEFAULT true,
  "rate_limit_per_minute" integer DEFAULT 60,
  CONSTRAINT board_api_tokens_pkey PRIMARY KEY (id),
  CONSTRAINT board_api_tokens_token_hash_key UNIQUE (token_hash)
);

CREATE TABLE board_clients (
  "id" uuid NOT NULL DEFAULT extensions.uuid_generate_v4(),
  "board_id" uuid NOT NULL,
  "client_id" uuid NOT NULL,
  "assigned_by" uuid,
  "can_delete_own" boolean DEFAULT true,
  "can_edit_after_submission" boolean DEFAULT true,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "client_external_id" text,
  CONSTRAINT board_clients_board_id_client_id_key UNIQUE (board_id, client_id),
  CONSTRAINT board_clients_pkey PRIMARY KEY (id)
);

CREATE TABLE board_favorites (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "board_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT board_favorites_board_id_user_id_key UNIQUE (board_id, user_id),
  CONSTRAINT board_favorites_pkey PRIMARY KEY (id)
);

CREATE TABLE board_invitations (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "board_id" uuid NOT NULL,
  "email" text NOT NULL,
  "invited_by" uuid NOT NULL,
  "token" uuid NOT NULL DEFAULT gen_random_uuid(),
  "role" text DEFAULT 'MEMBER'::text,
  "status" text DEFAULT 'pending'::text,
  "created_at" timestamp with time zone DEFAULT now(),
  "expires_at" timestamp with time zone DEFAULT (now() + '7 days'::interval),
  CONSTRAINT board_invitations_pkey PRIMARY KEY (id),
  CONSTRAINT board_invitations_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text, 'expired'::text]))),
  CONSTRAINT board_invitations_token_key UNIQUE (token)
);

CREATE TABLE board_notes (
  "id" uuid NOT NULL DEFAULT extensions.uuid_generate_v4(),
  "board_id" uuid NOT NULL,
  "content" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "created_at" timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  "updated_at" timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT board_notes_board_id_key UNIQUE (board_id),
  CONSTRAINT board_notes_pkey PRIMARY KEY (id)
);

CREATE TABLE board_order (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL,
  "board_ids" text[] NOT NULL DEFAULT ARRAY[]::text[],
  "updated_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT board_order_pkey PRIMARY KEY (id),
  CONSTRAINT board_order_user_id_key UNIQUE (user_id)
);

CREATE TABLE board_templates (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "description" text,
  "is_custom" boolean DEFAULT true,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT board_templates_pkey PRIMARY KEY (id)
);

CREATE TABLE boards (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "title" text DEFAULT 'Board title'::text,
  "user_id" uuid,
  "owner" text NOT NULL DEFAULT ''::text,
  "updated_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT boards_pkey PRIMARY KEY (id)
);

CREATE TABLE chat_attachments (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "message_id" uuid NOT NULL,
  "file_name" text NOT NULL,
  "file_path" text NOT NULL,
  "file_size" bigint NOT NULL,
  "mime_type" text NOT NULL,
  "uploaded_by" uuid NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT chat_attachments_pkey PRIMARY KEY (id)
);

CREATE TABLE chat_channel_members (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "channel_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "role" character varying(10) NOT NULL DEFAULT 'member'::character varying,
  "last_read_at" timestamp with time zone DEFAULT now(),
  "muted" boolean NOT NULL DEFAULT false,
  "joined_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT chat_channel_members_channel_id_user_id_key UNIQUE (channel_id, user_id),
  CONSTRAINT chat_channel_members_pkey PRIMARY KEY (id),
  CONSTRAINT chat_channel_members_role_check CHECK (((role)::text = ANY ((ARRAY['admin'::character varying, 'member'::character varying])::text[])))
);

CREATE TABLE chat_channels (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text,
  "type" character varying(10) NOT NULL,
  "description" text,
  "created_by" uuid NOT NULL,
  "avatar_url" text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT chat_channels_pkey PRIMARY KEY (id),
  CONSTRAINT chat_channels_type_check CHECK (((type)::text = ANY ((ARRAY['dm'::character varying, 'group'::character varying])::text[])))
);

CREATE TABLE chat_messages (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "channel_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "content" text NOT NULL,
  "parent_id" uuid,
  "is_edited" boolean NOT NULL DEFAULT false,
  "is_deleted" boolean NOT NULL DEFAULT false,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  "is_pinned" boolean NOT NULL DEFAULT false,
  "pinned_by" uuid,
  "pinned_at" timestamp with time zone,
  CONSTRAINT chat_messages_pkey PRIMARY KEY (id)
);

CREATE TABLE chat_reactions (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "message_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "emoji" text NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT chat_reactions_message_id_user_id_emoji_key UNIQUE (message_id, user_id, emoji),
  CONSTRAINT chat_reactions_pkey PRIMARY KEY (id)
);

CREATE TABLE columns (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "board_id" uuid DEFAULT gen_random_uuid(),
  "title" text,
  "order" smallint,
  CONSTRAINT columns_pkey PRIMARY KEY (id)
);

CREATE TABLE comment_images (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "comment_id" uuid,
  "file_name" text NOT NULL,
  "file_path" text NOT NULL,
  "file_size" integer NOT NULL,
  "mime_type" text NOT NULL,
  "uploaded_by" uuid,
  "created_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT comment_images_pkey PRIMARY KEY (id)
);

CREATE TABLE crm_activities (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL,
  "contact_id" uuid,
  "deal_id" uuid,
  "type" text NOT NULL,
  "subject" text,
  "body" text,
  "date" timestamp with time zone DEFAULT now(),
  "created_by" uuid,
  "created_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT crm_activities_pkey PRIMARY KEY (id),
  CONSTRAINT crm_activities_type_check CHECK ((type = ANY (ARRAY['email'::text, 'call'::text, 'meeting'::text, 'note'::text])))
);

CREATE TABLE crm_api_keys (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "key_hash" text NOT NULL,
  "created_by" uuid,
  "active" boolean DEFAULT true,
  "created_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT crm_api_keys_key_hash_key UNIQUE (key_hash),
  CONSTRAINT crm_api_keys_pkey PRIMARY KEY (id)
);

CREATE TABLE crm_companies (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "domain" text,
  "address" text,
  "phone" text,
  "email" text,
  "industry" text,
  "notes" text,
  "created_by" uuid,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT crm_companies_pkey PRIMARY KEY (id)
);

CREATE TABLE crm_contacts (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL,
  "first_name" text NOT NULL,
  "last_name" text NOT NULL,
  "email" text,
  "phone" text,
  "position" text,
  "notes" text,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT crm_contacts_pkey PRIMARY KEY (id)
);

CREATE TABLE crm_deal_boards (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "deal_id" uuid NOT NULL,
  "board_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT crm_deal_boards_deal_id_key UNIQUE (deal_id),
  CONSTRAINT crm_deal_boards_pkey PRIMARY KEY (id)
);

CREATE TABLE crm_deal_contacts (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "deal_id" uuid NOT NULL,
  "contact_id" uuid NOT NULL,
  CONSTRAINT crm_deal_contacts_deal_id_contact_id_key UNIQUE (deal_id, contact_id),
  CONSTRAINT crm_deal_contacts_pkey PRIMARY KEY (id)
);

CREATE TABLE crm_deal_partners (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "deal_id" uuid NOT NULL,
  "company_id" uuid NOT NULL,
  "contact_id" uuid,
  CONSTRAINT crm_deal_partners_deal_id_company_id_key UNIQUE (deal_id, company_id),
  CONSTRAINT crm_deal_partners_pkey PRIMARY KEY (id)
);

CREATE TABLE crm_deal_sources (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT crm_deal_sources_name_key UNIQUE (name),
  CONSTRAINT crm_deal_sources_pkey PRIMARY KEY (id)
);

CREATE TABLE crm_deals (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "title" text NOT NULL,
  "company_id" uuid NOT NULL,
  "contact_id" uuid,
  "stage" text NOT NULL DEFAULT 'lead'::text,
  "value" numeric DEFAULT 0,
  "value_max" numeric DEFAULT 0,
  "currency" text DEFAULT 'PLN'::text,
  "probability" integer DEFAULT 10,
  "expected_close_date" date,
  "notes" text,
  "created_by" uuid,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "source" text,
  CONSTRAINT crm_deals_pkey PRIMARY KEY (id),
  CONSTRAINT crm_deals_stage_check CHECK ((stage = ANY (ARRAY['lead'::text, 'qualification'::text, 'proposal'::text, 'negotiation'::text, 'won'::text, 'lost'::text])))
);

CREATE TABLE crm_exchange_rates (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "currency" text NOT NULL,
  "rate_to_pln" numeric NOT NULL,
  "fetched_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT crm_exchange_rates_currency_key UNIQUE (currency),
  CONSTRAINT crm_exchange_rates_pkey PRIMARY KEY (id)
);

CREATE TABLE dashboards (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "title" text NOT NULL,
  "owner" text,
  "created_at" timestamp without time zone DEFAULT now(),
  CONSTRAINT dashboards_pkey PRIMARY KEY (id)
);

CREATE TABLE mcp_audit_log (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "user_id" uuid,
  "user_email" character varying(255),
  "client_id" character varying(100),
  "tool" character varying(100) NOT NULL,
  "args" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "outcome" character varying(20) NOT NULL,
  "message" text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT mcp_audit_log_outcome_check CHECK (((outcome)::text = ANY ((ARRAY['ok'::character varying, 'error'::character varying])::text[]))),
  CONSTRAINT mcp_audit_log_pkey PRIMARY KEY (id)
);

CREATE TABLE notification_preferences (
  "id" uuid NOT NULL DEFAULT extensions.uuid_generate_v4(),
  "user_id" uuid,
  "email_task_assigned" boolean DEFAULT true,
  "email_status_changed" boolean DEFAULT true,
  "email_new_comment" boolean DEFAULT true,
  "email_due_date_changed" boolean DEFAULT true,
  "created_at" timestamp without time zone DEFAULT now(),
  "updated_at" timestamp without time zone DEFAULT now(),
  "email_task_unassigned" boolean DEFAULT true,
  "email_priority_changed" boolean DEFAULT true,
  "email_collaborator_added" boolean DEFAULT true,
  "email_collaborator_removed" boolean DEFAULT true,
  "push_enabled" boolean NOT NULL DEFAULT true,
  "push_chat_enabled" boolean NOT NULL DEFAULT true,
  CONSTRAINT notification_preferences_pkey PRIMARY KEY (id),
  CONSTRAINT notification_preferences_user_id_key UNIQUE (user_id)
);

CREATE TABLE notifications (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL,
  "type" text NOT NULL,
  "task_id" uuid,
  "board_id" uuid,
  "message" text,
  "read" boolean DEFAULT false,
  "created_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT notifications_pkey PRIMARY KEY (id)
);

CREATE TABLE oauth_authorization_codes (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "code_hash" character varying(64) NOT NULL,
  "client_id" character varying(100) NOT NULL,
  "user_id" uuid NOT NULL,
  "redirect_uri" text NOT NULL,
  "code_challenge" character varying(128) NOT NULL,
  "scope" character varying(100) NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "used_at" timestamp with time zone,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "board_id" uuid,
  CONSTRAINT oauth_authorization_codes_code_hash_key UNIQUE (code_hash),
  CONSTRAINT oauth_authorization_codes_pkey PRIMARY KEY (id)
);

CREATE TABLE oauth_clients (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "client_id" character varying(100) NOT NULL,
  "name" character varying(100) NOT NULL,
  "redirect_uris" text[] NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT oauth_clients_client_id_key UNIQUE (client_id),
  CONSTRAINT oauth_clients_pkey PRIMARY KEY (id)
);

CREATE TABLE oauth_tokens (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "access_hash" character varying(64) NOT NULL,
  "refresh_hash" character varying(64) NOT NULL,
  "client_id" character varying(100) NOT NULL,
  "user_id" uuid NOT NULL,
  "scope" character varying(100) NOT NULL,
  "access_expires_at" timestamp with time zone NOT NULL,
  "refresh_expires_at" timestamp with time zone NOT NULL,
  "revoked_at" timestamp with time zone,
  "last_used_at" timestamp with time zone,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "board_id" uuid,
  CONSTRAINT oauth_tokens_access_hash_key UNIQUE (access_hash),
  CONSTRAINT oauth_tokens_pkey PRIMARY KEY (id),
  CONSTRAINT oauth_tokens_refresh_hash_key UNIQUE (refresh_hash),
  CONSTRAINT oauth_tokens_tickets_board_check CHECK ((((scope)::text <> 'nokan:tickets'::text) OR (board_id IS NOT NULL)))
);

CREATE TABLE priorities (
  "id" text NOT NULL DEFAULT extensions.uuid_generate_v4(),
  "label" text NOT NULL,
  "color" text NOT NULL,
  "order_index" integer NOT NULL DEFAULT 0,
  "is_system" boolean DEFAULT false,
  "board_id" uuid,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT priorities_board_id_label_key UNIQUE (board_id, label),
  CONSTRAINT priorities_pkey PRIMARY KEY (id)
);

CREATE TABLE profiles (
  "id" text NOT NULL,
  "name" text,
  "email" text,
  "image" text,
  "last_seen" timestamp with time zone,
  CONSTRAINT profiles_pkey PRIMARY KEY (id)
);

CREATE TABLE push_subscriptions (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL,
  "endpoint" text NOT NULL,
  "p256dh" text NOT NULL,
  "auth" text NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT push_subscriptions_pkey PRIMARY KEY (id),
  CONSTRAINT push_subscriptions_user_id_endpoint_key UNIQUE (user_id, endpoint)
);

CREATE TABLE slack_integrations (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "board_id" uuid NOT NULL,
  "channel_id" text NOT NULL,
  "channel_name" text,
  "workspace_name" text,
  "team_id" text,
  "access_token" text NOT NULL,
  "created_by" uuid,
  "active" boolean DEFAULT true,
  "created_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT slack_integrations_board_id_key UNIQUE (board_id),
  CONSTRAINT slack_integrations_pkey PRIMARY KEY (id)
);

CREATE TABLE statuses (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "board_id" uuid NOT NULL,
  "label" character varying(100) NOT NULL,
  "color" character varying(7) NOT NULL DEFAULT '#94a3b8'::character varying,
  "order_index" integer NOT NULL DEFAULT 0,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT statuses_pkey PRIMARY KEY (id)
);

CREATE TABLE submissions (
  "id" uuid NOT NULL DEFAULT extensions.uuid_generate_v4(),
  "title" character varying(255) NOT NULL,
  "description" text NOT NULL,
  "priority" character varying(50) NOT NULL DEFAULT 'medium'::character varying,
  "client_id" uuid NOT NULL,
  "board_id" uuid NOT NULL,
  "column_id" uuid NOT NULL,
  "task_id" uuid,
  "status" character varying(50) NOT NULL DEFAULT 'pending'::character varying,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "priority_id" text,
  "status_id" text,
  CONSTRAINT submissions_pkey PRIMARY KEY (id),
  CONSTRAINT submissions_task_id_key UNIQUE (task_id)
);

CREATE TABLE task_attachments (
  "id" uuid NOT NULL DEFAULT extensions.uuid_generate_v4(),
  "task_id" uuid NOT NULL,
  "file_name" text NOT NULL,
  "file_path" text NOT NULL,
  "file_size" integer,
  "mime_type" text,
  "uploaded_by" uuid,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT task_attachments_pkey PRIMARY KEY (id)
);

CREATE TABLE task_collaborators (
  "id" uuid NOT NULL DEFAULT extensions.uuid_generate_v4(),
  "task_id" uuid,
  "user_id" uuid,
  "created_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT task_collaborators_pkey PRIMARY KEY (id),
  CONSTRAINT task_collaborators_task_id_user_id_key UNIQUE (task_id, user_id)
);

CREATE TABLE task_comments (
  "id" uuid NOT NULL DEFAULT extensions.uuid_generate_v4(),
  "task_id" uuid NOT NULL,
  "user_id" uuid,
  "content" text NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  "parent_id" uuid,
  "mentions" jsonb DEFAULT '[]'::jsonb,
  "source" character varying(50) DEFAULT 'user'::character varying,
  "author_email" character varying(255),
  CONSTRAINT task_comments_pkey PRIMARY KEY (id)
);

CREATE TABLE task_images (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "task_id" uuid NOT NULL,
  "file_name" text NOT NULL,
  "file_path" text NOT NULL,
  "file_size" integer NOT NULL,
  "mime_type" text NOT NULL,
  "uploaded_by" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT task_images_pkey PRIMARY KEY (id)
);

CREATE TABLE task_snapshots (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "task_id" uuid NOT NULL,
  "version" integer NOT NULL DEFAULT 1,
  "changed_by" uuid,
  "snapshot" jsonb NOT NULL,
  "changed_fields" text[] NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT task_snapshots_pkey PRIMARY KEY (id),
  CONSTRAINT task_snapshots_task_id_version_key UNIQUE (task_id, version)
);

CREATE TABLE tasks (
  "id" uuid NOT NULL DEFAULT extensions.uuid_generate_v4(),
  "title" text,
  "description" text,
  "board_id" uuid NOT NULL,
  "column_id" uuid NOT NULL,
  "user_id" uuid,
  "priority" text,
  "sort_order" integer NOT NULL DEFAULT 0,
  "completed" boolean NOT NULL DEFAULT false,
  "start_date" date,
  "end_date" date,
  "due_date" date,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  "priority_id" text,
  "status_id" text,
  "created_by" uuid,
  "recurrence_column_id" uuid,
  "is_recurring" boolean DEFAULT false,
  "recurrence_type" text,
  "recurrence_interval" integer DEFAULT 1,
  "next_occurrence_date" date,
  "type" character varying(20) DEFAULT 'task'::character varying,
  "parent_id" uuid,
  "bug_url" text,
  "bug_scenario" text,
  "agent_track" character varying(20),
  "agent_autonomy" character varying(20),
  "agent_goal" text,
  "agent_context" text,
  "definition_of_done" text,
  "estimate_hours" numeric(5,1),
  "agent_output_url" text,
  "external_source" character varying(50),
  "external_id" character varying(200),
  CONSTRAINT only_task_as_subtask CHECK (((parent_id IS NULL) OR ((type)::text = 'task'::text))),
  CONSTRAINT story_no_parent CHECK ((NOT (((type)::text = 'story'::text) AND (parent_id IS NOT NULL)))),
  CONSTRAINT story_no_recurring CHECK ((NOT (((type)::text = 'story'::text) AND (is_recurring = true)))),
  CONSTRAINT tasks_agent_autonomy_check CHECK (((agent_autonomy IS NULL) OR ((agent_autonomy)::text = ANY ((ARRAY['auto'::character varying, 'approval'::character varying, 'human'::character varying])::text[])))),
  CONSTRAINT tasks_agent_track_check CHECK (((agent_track IS NULL) OR ((agent_track)::text = ANY ((ARRAY['sales'::character varying, 'marketing'::character varying, 'tech'::character varying])::text[])))),
  CONSTRAINT tasks_estimate_hours_check CHECK (((estimate_hours IS NULL) OR ((estimate_hours > (0)::numeric) AND (estimate_hours <= (999)::numeric)))),
  CONSTRAINT tasks_external_ref_check CHECK (((external_source IS NULL) = (external_id IS NULL))),
  CONSTRAINT tasks_pkey PRIMARY KEY (id),
  CONSTRAINT tasks_type_check CHECK (((type)::text = ANY ((ARRAY['task'::character varying, 'story'::character varying, 'bug'::character varying])::text[])))
);

CREATE TABLE team_boards (
  "team_id" uuid NOT NULL,
  "board_id" uuid NOT NULL,
  CONSTRAINT team_boards_pkey PRIMARY KEY (team_id, board_id)
);

CREATE TABLE team_members (
  "id" uuid NOT NULL DEFAULT extensions.uuid_generate_v4(),
  "team_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT timezone('utc'::text, now()),
  CONSTRAINT team_members_pkey PRIMARY KEY (id)
);

CREATE TABLE teams (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "name" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT timezone('utc'::text, now()),
  "board_id" uuid,
  "owner_id" uuid,
  CONSTRAINT teams_pkey PRIMARY KEY (id)
);

CREATE TABLE template_columns (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "template_id" uuid,
  "title" text NOT NULL,
  "order" integer NOT NULL,
  "created_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT template_columns_pkey PRIMARY KEY (id)
);

CREATE TABLE template_tasks (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "template_id" uuid,
  "column_id" uuid,
  "title" text NOT NULL,
  "description" text,
  "sort_order" integer DEFAULT 0,
  "created_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT template_tasks_pkey PRIMARY KEY (id)
);

CREATE TABLE users (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "google_id" text,
  "email" text NOT NULL,
  "name" text,
  "created_at" timestamp with time zone DEFAULT now(),
  "image" text,
  "role" user_role DEFAULT 'CLIENT'::user_role,
  "external_id" text,
  "custom_image" text,
  "custom_name" text,
  "password_hash" text,
  "github_id" text,
  CONSTRAINT users_email_key UNIQUE (email),
  CONSTRAINT users_external_id_key UNIQUE (external_id),
  CONSTRAINT users_google_id_key UNIQUE (google_id),
  CONSTRAINT users_pkey PRIMARY KEY (id)
);

CREATE TABLE wiki_pages (
  "id" uuid NOT NULL DEFAULT gen_random_uuid(),
  "title" text NOT NULL DEFAULT 'Nowa strona'::text,
  "content" jsonb,
  "icon" text,
  "parent_id" uuid,
  "sort_order" integer DEFAULT 0,
  "created_by" uuid,
  "updated_by" uuid,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "board_id" uuid,
  CONSTRAINT wiki_pages_pkey PRIMARY KEY (id)
);

ALTER TABLE board_api_tokens ADD CONSTRAINT board_api_tokens_board_id_fkey FOREIGN KEY (board_id) REFERENCES boards(id) ON DELETE CASCADE;
ALTER TABLE board_api_tokens ADD CONSTRAINT board_api_tokens_created_by_fkey FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE board_clients ADD CONSTRAINT board_clients_assigned_by_fkey FOREIGN KEY (assigned_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE board_clients ADD CONSTRAINT board_clients_board_id_fkey FOREIGN KEY (board_id) REFERENCES boards(id) ON DELETE CASCADE;
ALTER TABLE board_clients ADD CONSTRAINT board_clients_client_id_fkey FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE board_favorites ADD CONSTRAINT board_favorites_board_id_fkey FOREIGN KEY (board_id) REFERENCES boards(id) ON DELETE CASCADE;
ALTER TABLE board_favorites ADD CONSTRAINT board_favorites_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE board_invitations ADD CONSTRAINT board_invitations_board_id_fkey FOREIGN KEY (board_id) REFERENCES boards(id) ON DELETE CASCADE;
ALTER TABLE board_invitations ADD CONSTRAINT board_invitations_invited_by_fkey FOREIGN KEY (invited_by) REFERENCES users(id);
ALTER TABLE board_notes ADD CONSTRAINT board_notes_board_id_fkey FOREIGN KEY (board_id) REFERENCES boards(id) ON DELETE CASCADE;
ALTER TABLE board_order ADD CONSTRAINT board_order_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE boards ADD CONSTRAINT boards_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id);
ALTER TABLE chat_attachments ADD CONSTRAINT chat_attachments_message_id_fkey FOREIGN KEY (message_id) REFERENCES chat_messages(id) ON DELETE CASCADE;
ALTER TABLE chat_attachments ADD CONSTRAINT chat_attachments_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE chat_channel_members ADD CONSTRAINT chat_channel_members_channel_id_fkey FOREIGN KEY (channel_id) REFERENCES chat_channels(id) ON DELETE CASCADE;
ALTER TABLE chat_channel_members ADD CONSTRAINT chat_channel_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE chat_channels ADD CONSTRAINT chat_channels_created_by_fkey FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE chat_messages ADD CONSTRAINT chat_messages_channel_id_fkey FOREIGN KEY (channel_id) REFERENCES chat_channels(id) ON DELETE CASCADE;
ALTER TABLE chat_messages ADD CONSTRAINT chat_messages_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES chat_messages(id) ON DELETE CASCADE;
ALTER TABLE chat_messages ADD CONSTRAINT chat_messages_pinned_by_fkey FOREIGN KEY (pinned_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE chat_messages ADD CONSTRAINT chat_messages_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE chat_reactions ADD CONSTRAINT chat_reactions_message_id_fkey FOREIGN KEY (message_id) REFERENCES chat_messages(id) ON DELETE CASCADE;
ALTER TABLE chat_reactions ADD CONSTRAINT chat_reactions_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE columns ADD CONSTRAINT fk_board FOREIGN KEY (board_id) REFERENCES boards(id) ON DELETE CASCADE;
ALTER TABLE comment_images ADD CONSTRAINT comment_images_comment_id_fkey FOREIGN KEY (comment_id) REFERENCES task_comments(id) ON DELETE CASCADE;
ALTER TABLE comment_images ADD CONSTRAINT comment_images_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES users(id);
ALTER TABLE crm_activities ADD CONSTRAINT crm_activities_company_id_fkey FOREIGN KEY (company_id) REFERENCES crm_companies(id) ON DELETE CASCADE;
ALTER TABLE crm_activities ADD CONSTRAINT crm_activities_contact_id_fkey FOREIGN KEY (contact_id) REFERENCES crm_contacts(id) ON DELETE SET NULL;
ALTER TABLE crm_activities ADD CONSTRAINT crm_activities_created_by_fkey FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE crm_activities ADD CONSTRAINT crm_activities_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES crm_deals(id) ON DELETE SET NULL;
ALTER TABLE crm_api_keys ADD CONSTRAINT crm_api_keys_created_by_fkey FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE crm_companies ADD CONSTRAINT crm_companies_created_by_fkey FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE crm_contacts ADD CONSTRAINT crm_contacts_company_id_fkey FOREIGN KEY (company_id) REFERENCES crm_companies(id) ON DELETE CASCADE;
ALTER TABLE crm_deal_boards ADD CONSTRAINT crm_deal_boards_board_id_fkey FOREIGN KEY (board_id) REFERENCES boards(id) ON DELETE CASCADE;
ALTER TABLE crm_deal_boards ADD CONSTRAINT crm_deal_boards_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES crm_deals(id) ON DELETE CASCADE;
ALTER TABLE crm_deal_contacts ADD CONSTRAINT crm_deal_contacts_contact_id_fkey FOREIGN KEY (contact_id) REFERENCES crm_contacts(id) ON DELETE CASCADE;
ALTER TABLE crm_deal_contacts ADD CONSTRAINT crm_deal_contacts_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES crm_deals(id) ON DELETE CASCADE;
ALTER TABLE crm_deal_partners ADD CONSTRAINT crm_deal_partners_company_id_fkey FOREIGN KEY (company_id) REFERENCES crm_companies(id) ON DELETE CASCADE;
ALTER TABLE crm_deal_partners ADD CONSTRAINT crm_deal_partners_contact_id_fkey FOREIGN KEY (contact_id) REFERENCES crm_contacts(id) ON DELETE SET NULL;
ALTER TABLE crm_deal_partners ADD CONSTRAINT crm_deal_partners_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES crm_deals(id) ON DELETE CASCADE;
ALTER TABLE crm_deals ADD CONSTRAINT crm_deals_company_id_fkey FOREIGN KEY (company_id) REFERENCES crm_companies(id) ON DELETE CASCADE;
ALTER TABLE crm_deals ADD CONSTRAINT crm_deals_contact_id_fkey FOREIGN KEY (contact_id) REFERENCES crm_contacts(id) ON DELETE SET NULL;
ALTER TABLE crm_deals ADD CONSTRAINT crm_deals_created_by_fkey FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE dashboards ADD CONSTRAINT dashboards_owner_fkey FOREIGN KEY (owner) REFERENCES users(email) ON DELETE CASCADE;
ALTER TABLE mcp_audit_log ADD CONSTRAINT mcp_audit_log_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE notification_preferences ADD CONSTRAINT notification_preferences_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id);
ALTER TABLE oauth_authorization_codes ADD CONSTRAINT oauth_authorization_codes_board_id_fkey FOREIGN KEY (board_id) REFERENCES boards(id) ON DELETE CASCADE;
ALTER TABLE oauth_authorization_codes ADD CONSTRAINT oauth_authorization_codes_client_id_fkey FOREIGN KEY (client_id) REFERENCES oauth_clients(client_id) ON DELETE CASCADE;
ALTER TABLE oauth_authorization_codes ADD CONSTRAINT oauth_authorization_codes_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE oauth_tokens ADD CONSTRAINT oauth_tokens_board_id_fkey FOREIGN KEY (board_id) REFERENCES boards(id) ON DELETE CASCADE;
ALTER TABLE oauth_tokens ADD CONSTRAINT oauth_tokens_client_id_fkey FOREIGN KEY (client_id) REFERENCES oauth_clients(client_id) ON DELETE CASCADE;
ALTER TABLE oauth_tokens ADD CONSTRAINT oauth_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE priorities ADD CONSTRAINT priorities_board_id_fkey FOREIGN KEY (board_id) REFERENCES boards(id) ON DELETE CASCADE;
ALTER TABLE push_subscriptions ADD CONSTRAINT push_subscriptions_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE slack_integrations ADD CONSTRAINT slack_integrations_board_id_fkey FOREIGN KEY (board_id) REFERENCES boards(id) ON DELETE CASCADE;
ALTER TABLE slack_integrations ADD CONSTRAINT slack_integrations_created_by_fkey FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE statuses ADD CONSTRAINT statuses_board_id_fkey FOREIGN KEY (board_id) REFERENCES boards(id) ON DELETE CASCADE;
ALTER TABLE submissions ADD CONSTRAINT submissions_board_id_fkey FOREIGN KEY (board_id) REFERENCES boards(id) ON DELETE CASCADE;
ALTER TABLE submissions ADD CONSTRAINT submissions_client_id_fkey FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE submissions ADD CONSTRAINT submissions_column_id_fkey FOREIGN KEY (column_id) REFERENCES columns(id) ON DELETE CASCADE;
ALTER TABLE submissions ADD CONSTRAINT submissions_priority_id_fkey FOREIGN KEY (priority_id) REFERENCES priorities(id) ON DELETE SET NULL;
ALTER TABLE submissions ADD CONSTRAINT submissions_task_id_fkey FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE;
ALTER TABLE task_attachments ADD CONSTRAINT task_attachments_task_id_fkey FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE;
ALTER TABLE task_attachments ADD CONSTRAINT task_attachments_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE task_collaborators ADD CONSTRAINT task_collaborators_task_id_fkey FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE;
ALTER TABLE task_collaborators ADD CONSTRAINT task_collaborators_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE task_comments ADD CONSTRAINT task_comments_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES task_comments(id) ON DELETE CASCADE;
ALTER TABLE task_comments ADD CONSTRAINT task_comments_task_id_fkey FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE;
ALTER TABLE task_comments ADD CONSTRAINT task_comments_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE task_images ADD CONSTRAINT task_images_task_id_fkey FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE;
ALTER TABLE task_images ADD CONSTRAINT task_images_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES users(id);
ALTER TABLE task_snapshots ADD CONSTRAINT task_snapshots_changed_by_fkey FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE task_snapshots ADD CONSTRAINT task_snapshots_task_id_fkey FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE;
ALTER TABLE tasks ADD CONSTRAINT tasks_board_id_fkey FOREIGN KEY (board_id) REFERENCES boards(id) ON DELETE CASCADE;
ALTER TABLE tasks ADD CONSTRAINT tasks_column_id_fkey FOREIGN KEY (column_id) REFERENCES columns(id) ON DELETE CASCADE;
ALTER TABLE tasks ADD CONSTRAINT tasks_created_by_fkey FOREIGN KEY (created_by) REFERENCES users(id);
ALTER TABLE tasks ADD CONSTRAINT tasks_parent_fk FOREIGN KEY (parent_id) REFERENCES tasks(id) ON DELETE CASCADE;
ALTER TABLE tasks ADD CONSTRAINT tasks_priority_fkey FOREIGN KEY (priority) REFERENCES priorities(id) ON DELETE SET NULL;
ALTER TABLE tasks ADD CONSTRAINT tasks_priority_id_fkey FOREIGN KEY (priority_id) REFERENCES priorities(id) ON DELETE SET NULL;
ALTER TABLE tasks ADD CONSTRAINT tasks_recurrence_column_id_fkey FOREIGN KEY (recurrence_column_id) REFERENCES columns(id) ON DELETE SET NULL;
ALTER TABLE tasks ADD CONSTRAINT tasks_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE team_boards ADD CONSTRAINT team_boards_board_id_fkey FOREIGN KEY (board_id) REFERENCES boards(id) ON DELETE CASCADE;
ALTER TABLE team_boards ADD CONSTRAINT team_boards_team_id_fkey FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE;
ALTER TABLE team_members ADD CONSTRAINT fk_team_id FOREIGN KEY (team_id) REFERENCES teams(id);
ALTER TABLE team_members ADD CONSTRAINT fk_team_members_team_id FOREIGN KEY (team_id) REFERENCES teams(id);
ALTER TABLE team_members ADD CONSTRAINT fk_team_members_user_id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE team_members ADD CONSTRAINT fk_user_id FOREIGN KEY (user_id) REFERENCES users(id);
ALTER TABLE team_members ADD CONSTRAINT team_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id);
ALTER TABLE teams ADD CONSTRAINT fk_teams_owner FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE teams ADD CONSTRAINT teams_board_id_fkey FOREIGN KEY (board_id) REFERENCES boards(id);
ALTER TABLE template_columns ADD CONSTRAINT template_columns_template_id_fkey FOREIGN KEY (template_id) REFERENCES board_templates(id) ON DELETE CASCADE;
ALTER TABLE template_tasks ADD CONSTRAINT template_tasks_column_id_fkey FOREIGN KEY (column_id) REFERENCES template_columns(id) ON DELETE CASCADE;
ALTER TABLE template_tasks ADD CONSTRAINT template_tasks_template_id_fkey FOREIGN KEY (template_id) REFERENCES board_templates(id) ON DELETE CASCADE;
ALTER TABLE wiki_pages ADD CONSTRAINT wiki_pages_board_id_fkey FOREIGN KEY (board_id) REFERENCES boards(id) ON DELETE CASCADE;
ALTER TABLE wiki_pages ADD CONSTRAINT wiki_pages_created_by_fkey FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE wiki_pages ADD CONSTRAINT wiki_pages_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES wiki_pages(id) ON DELETE CASCADE;
ALTER TABLE wiki_pages ADD CONSTRAINT wiki_pages_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX idx_board_api_tokens_active ON board_api_tokens USING btree (is_active) WHERE (is_active = true);
CREATE INDEX idx_board_api_tokens_board ON board_api_tokens USING btree (board_id);
CREATE INDEX idx_board_api_tokens_hash ON board_api_tokens USING btree (token_hash);
CREATE INDEX idx_board_clients_assigned_by ON board_clients USING btree (assigned_by);
CREATE INDEX idx_board_clients_board_id ON board_clients USING btree (board_id);
CREATE INDEX idx_board_clients_client_id ON board_clients USING btree (client_id);
CREATE INDEX idx_board_clients_external_id ON board_clients USING btree (client_external_id);
CREATE UNIQUE INDEX idx_board_invitations_pending ON board_invitations USING btree (board_id, lower(email)) WHERE (status = 'pending'::text);
CREATE INDEX idx_board_invitations_token ON board_invitations USING btree (token);
CREATE INDEX board_notes_board_id_idx ON board_notes USING btree (board_id);
CREATE INDEX idx_boards_owner ON boards USING btree (owner);
CREATE INDEX idx_chat_messages_channel ON chat_messages USING btree (channel_id, created_at DESC);
CREATE INDEX idx_chat_messages_parent ON chat_messages USING btree (parent_id) WHERE (parent_id IS NOT NULL);
CREATE INDEX idx_chat_messages_pinned ON chat_messages USING btree (channel_id) WHERE (is_pinned = true);
CREATE INDEX idx_comment_images_comment_id ON comment_images USING btree (comment_id);
CREATE INDEX idx_comment_images_uploaded_by ON comment_images USING btree (uploaded_by);
CREATE INDEX idx_crm_activities_company_id ON crm_activities USING btree (company_id);
CREATE INDEX idx_crm_activities_deal_id ON crm_activities USING btree (deal_id);
CREATE INDEX idx_crm_api_keys_hash ON crm_api_keys USING btree (key_hash);
CREATE INDEX idx_crm_contacts_company_id ON crm_contacts USING btree (company_id);
CREATE INDEX idx_crm_deal_boards_board_id ON crm_deal_boards USING btree (board_id);
CREATE INDEX idx_crm_deal_contacts_contact ON crm_deal_contacts USING btree (contact_id);
CREATE INDEX idx_crm_deal_contacts_deal ON crm_deal_contacts USING btree (deal_id);
CREATE INDEX idx_crm_deals_company_id ON crm_deals USING btree (company_id);
CREATE INDEX idx_crm_deals_stage ON crm_deals USING btree (stage);
CREATE INDEX idx_mcp_audit_created ON mcp_audit_log USING btree (created_at);
CREATE INDEX idx_mcp_audit_user ON mcp_audit_log USING btree (user_id);
CREATE INDEX notifications_user_idx ON notifications USING btree (user_id, read, created_at DESC);
CREATE INDEX idx_oauth_codes_user ON oauth_authorization_codes USING btree (user_id);
CREATE INDEX idx_oauth_tokens_user ON oauth_tokens USING btree (user_id);
CREATE INDEX idx_priorities_board_id ON priorities USING btree (board_id);
CREATE INDEX idx_priorities_order ON priorities USING btree (order_index);
CREATE UNIQUE INDEX priorities_label_key ON priorities USING btree (lower(label));
CREATE UNIQUE INDEX priorities_label_unique ON priorities USING btree (label);
CREATE INDEX idx_slack_integrations_board ON slack_integrations USING btree (board_id);
CREATE INDEX idx_statuses_board_id ON statuses USING btree (board_id);
CREATE INDEX idx_statuses_order ON statuses USING btree (board_id, order_index);
CREATE INDEX idx_submissions_board_id ON submissions USING btree (board_id);
CREATE INDEX idx_submissions_client_id ON submissions USING btree (client_id);
CREATE INDEX idx_submissions_created_at ON submissions USING btree (created_at DESC);
CREATE INDEX idx_submissions_status ON submissions USING btree (status);
CREATE INDEX idx_submissions_task_id ON submissions USING btree (task_id);
CREATE INDEX idx_task_attachments_task_id ON task_attachments USING btree (task_id);
CREATE INDEX idx_task_collaborators_task_id ON task_collaborators USING btree (task_id);
CREATE INDEX idx_task_collaborators_user_id ON task_collaborators USING btree (user_id);
CREATE INDEX idx_task_comments_created_at ON task_comments USING btree (created_at DESC);
CREATE INDEX idx_task_comments_parent_id ON task_comments USING btree (parent_id);
CREATE INDEX idx_task_comments_task_id ON task_comments USING btree (task_id);
CREATE INDEX idx_task_images_task_id ON task_images USING btree (task_id);
CREATE INDEX idx_task_images_uploaded_by ON task_images USING btree (uploaded_by);
CREATE INDEX idx_task_snapshots_created_at ON task_snapshots USING btree (created_at DESC);
CREATE INDEX idx_task_snapshots_task_id ON task_snapshots USING btree (task_id);
CREATE INDEX idx_tasks_agent_track ON tasks USING btree (board_id, agent_track) WHERE (agent_track IS NOT NULL);
CREATE INDEX idx_tasks_board_id ON tasks USING btree (board_id);
CREATE INDEX idx_tasks_column_id ON tasks USING btree (column_id);
CREATE UNIQUE INDEX idx_tasks_external_ref ON tasks USING btree (board_id, external_source, external_id) WHERE (external_id IS NOT NULL);
CREATE INDEX idx_tasks_parent_id ON tasks USING btree (parent_id) WHERE (parent_id IS NOT NULL);
CREATE INDEX idx_tasks_type ON tasks USING btree (type);
CREATE INDEX idx_tasks_user_id ON tasks USING btree (user_id);
CREATE INDEX idx_users_custom_image ON users USING btree (custom_image);
CREATE INDEX idx_users_google_id ON users USING btree (google_id);
CREATE INDEX idx_wiki_pages_board ON wiki_pages USING btree (board_id);
CREATE INDEX idx_wiki_pages_parent ON wiki_pages USING btree (parent_id);
CREATE OR REPLACE FUNCTION public.update_board_api_tokens_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
NEW.updated_at = NOW();
RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.update_updated_at_task_attachments()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
NEW.updated_at = now();
RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.update_updated_at_task_comments()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
NEW.updated_at = now();
RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
NEW.updated_at = NOW();
RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.update_submissions_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
NEW.updated_at = NOW();
RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.update_priorities_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
NEW.updated_at = NOW();
RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.update_statuses_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
NEW.updated_at = NOW();
RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.update_board_clients_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
NEW.updated_at = NOW();
RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.create_default_statuses_for_board()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
INSERT INTO public.statuses (board_id, label, color, order_index)
VALUES
(NEW.id, 'Oczekujące', '#6748bb', 0),
(NEW.id, 'W trakcie', '#3b82f6', 1),
(NEW.id, 'Zakończone', '#10b981', 2),
(NEW.id, 'Anulowane', '#ef4444', 3);
RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.handle_recurring_task()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
new_sort_order INTEGER;
target_column_id UUID;
BEGIN
IF NEW.completed = true
AND OLD.completed = false
AND NEW.is_recurring = true THEN

target_column_id := COALESCE(NEW.recurrence_column_id, NEW.column_id);

SELECT COALESCE(MAX(sort_order), -1) + 1 INTO new_sort_order
FROM tasks
WHERE column_id = target_column_id
AND board_id = NEW.board_id;

INSERT INTO tasks (
title, description, column_id, board_id, priority, user_id, created_by,
sort_order, completed, images, start_date, end_date, due_date, status_id,
is_recurring, recurrence_type, recurrence_interval, recurrence_column_id
)
VALUES (
NEW.title,
NEW.description,
target_column_id,
NEW.board_id,
NEW.priority,
NEW.user_id,
NEW.created_by,
new_sort_order,
false, -- nowe zadanie nieukończone
NEW.images,
NEW.start_date,
NEW.end_date,
NEW.due_date,
NEW.status_id,
NEW.is_recurring,
NEW.recurrence_type,
NEW.recurrence_interval,
NEW.recurrence_column_id
);

END IF;

RETURN NEW;
END;
$function$
;
CREATE TRIGGER submissions_updated_at BEFORE UPDATE ON submissions FOR EACH ROW EXECUTE FUNCTION update_submissions_updated_at();
CREATE TRIGGER trigger_board_api_tokens_updated_at BEFORE UPDATE ON board_api_tokens FOR EACH ROW EXECUTE FUNCTION update_board_api_tokens_updated_at();
CREATE TRIGGER priorities_updated_at BEFORE UPDATE ON priorities FOR EACH ROW EXECUTE FUNCTION update_priorities_updated_at();
CREATE TRIGGER board_clients_updated_at BEFORE UPDATE ON board_clients FOR EACH ROW EXECUTE FUNCTION update_board_clients_updated_at();
CREATE TRIGGER update_statuses_updated_at BEFORE UPDATE ON statuses FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER set_updated_at_on_task_comments BEFORE UPDATE ON task_comments FOR EACH ROW EXECUTE FUNCTION update_updated_at_task_comments();
CREATE TRIGGER set_updated_at_on_tasks BEFORE UPDATE ON tasks FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER trigger_recurring_task AFTER UPDATE OF completed ON tasks FOR EACH ROW WHEN (((new.completed = true) AND (old.completed = false) AND (new.is_recurring = true))) EXECUTE FUNCTION handle_recurring_task();
CREATE TRIGGER set_updated_at_on_task_attachments BEFORE UPDATE ON task_attachments FOR EACH ROW EXECUTE FUNCTION update_updated_at_task_attachments();
CREATE TRIGGER create_statuses_on_board_creation AFTER INSERT ON boards FOR EACH ROW EXECUTE FUNCTION create_default_statuses_for_board();
