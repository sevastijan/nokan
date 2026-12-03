-- Migration: clear password hashes left in users
-- Run AFTER the code from PR "lock down anon access" is deployed (Supabase SQL Editor).
--
-- The new code reads and writes user_credentials only. Copy anything registered
-- between migration 022 and the deploy, then blank the column the anon key can read.
-- The column itself is dropped in the move to plain Postgres.

BEGIN;

INSERT INTO user_credentials (user_id, password_hash)
SELECT id, password_hash FROM users WHERE password_hash IS NOT NULL
ON CONFLICT (user_id) DO NOTHING;

UPDATE users SET password_hash = NULL WHERE password_hash IS NOT NULL;

COMMIT;
