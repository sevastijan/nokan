-- Leave Supabase: the changes that only make sense once the database is plain Postgres.

-- 1. Password hashes live in a table of their own (server only, never selected with users).
--    Idempotent, because migration 022 may already have created it on Supabase.
CREATE TABLE IF NOT EXISTS user_credentials (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    password_hash TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO user_credentials (user_id, password_hash)
SELECT id, password_hash FROM users WHERE password_hash IS NOT NULL
ON CONFLICT (user_id) DO NOTHING;

ALTER TABLE users DROP COLUMN IF EXISTS password_hash;

-- 2. Core gen_random_uuid() instead of uuid-ossp from the Supabase "extensions" schema.
ALTER TABLE board_clients ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE board_notes ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE notification_preferences ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE priorities ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE submissions ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE task_attachments ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE task_collaborators ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE task_comments ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE tasks ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE team_members ALTER COLUMN id SET DEFAULT gen_random_uuid();

-- 3. Recurring tasks: the trigger copied tasks.images, a column that no longer exists,
--    so completing any recurring task failed with "column images does not exist".
CREATE OR REPLACE FUNCTION handle_recurring_task()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
    new_sort_order INTEGER;
    target_column_id UUID;
BEGIN
    IF NEW.completed = true AND OLD.completed = false AND NEW.is_recurring = true THEN
        -- Target column: recurrence_column_id, falling back to the current column
        target_column_id := COALESCE(NEW.recurrence_column_id, NEW.column_id);

        SELECT COALESCE(MAX(sort_order), -1) + 1 INTO new_sort_order
        FROM tasks
        WHERE column_id = target_column_id AND board_id = NEW.board_id;

        INSERT INTO tasks (
            title, description, column_id, board_id, priority, user_id, created_by,
            sort_order, completed, start_date, end_date, due_date, status_id,
            is_recurring, recurrence_type, recurrence_interval, recurrence_column_id
        ) VALUES (
            NEW.title, NEW.description, target_column_id, NEW.board_id, NEW.priority, NEW.user_id, NEW.created_by,
            new_sort_order, false, NEW.start_date, NEW.end_date, NEW.due_date, NEW.status_id,
            NEW.is_recurring, NEW.recurrence_type, NEW.recurrence_interval, NEW.recurrence_column_id
        );
    END IF;
    RETURN NEW;
END;
$function$;
