-- Migration: take secrets and role changes out of reach of the public anon key
-- Run BEFORE deploying the code from this PR (Supabase SQL Editor).
--
-- The browser talks to PostgREST with the anon key that ships in the JS bundle,
-- and NextAuth never gives PostgREST a user, so every table without RLS was
-- readable and writable by anyone holding that key. This migration closes the
-- worst of it until the move to plain Postgres removes the anon key entirely:
--   * password hashes move to user_credentials (server only)
--   * app_settings (Slack client secret), slack_integrations (bot tokens),
--     crm_api_keys and push_subscriptions become server only
--   * anon may no longer change users.role or any column but the custom profile

BEGIN;

-- 1. Password hashes in their own server-only table
CREATE TABLE IF NOT EXISTS user_credentials (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    password_hash TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO user_credentials (user_id, password_hash)
SELECT id, password_hash FROM users WHERE password_hash IS NOT NULL
ON CONFLICT (user_id) DO NOTHING;

ALTER TABLE user_credentials ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON user_credentials FROM anon, authenticated;

-- 2. Server-only tables: RLS on with no policies (service_role bypasses RLS)
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE slack_integrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm_api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_settings, slack_integrations, crm_api_keys, push_subscriptions FROM anon, authenticated;

-- 3. users: anon keeps reading, may create its own row and edit the custom profile only
REVOKE INSERT, UPDATE, DELETE ON users FROM anon, authenticated;
GRANT INSERT (email, name, image, google_id) ON users TO anon, authenticated;
GRANT UPDATE (custom_name, custom_image) ON users TO anon, authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
