-- The profile page and the e-mail route use these two preferences, but the
-- columns never existed, so saving preferences failed with an unknown-column
-- error and the defaults were never stored.
ALTER TABLE public.notification_preferences
     ADD COLUMN IF NOT EXISTS email_mention boolean DEFAULT true,
     ADD COLUMN IF NOT EXISTS email_new_submission boolean DEFAULT true;
