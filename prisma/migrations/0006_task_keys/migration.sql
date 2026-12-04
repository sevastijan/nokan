-- Human-readable task keys such as "NG-12" instead of UUID fragments.
--
-- boards.key           short board code (A-Z, then A-Z/0-9, 2-5 chars), unique
-- boards.task_counter  last number handed out on the board
-- tasks.number         per-board sequence number; the key is `${boards.key}-${tasks.number}`
--
-- Numbers and default keys are assigned by triggers, so every insert path
-- (UI, MCP, public API, templates, recurrence) gets them without app code.
-- Existing boards get a key derived from their title; existing tasks are
-- numbered per board in created_at order. Runs automatically with
-- `prisma migrate deploy` on each deploy.

-- 1. Columns (nullable while backfilling)
ALTER TABLE public.boards
     ADD COLUMN IF NOT EXISTS key varchar(5),
     ADD COLUMN IF NOT EXISTS task_counter integer NOT NULL DEFAULT 0;

ALTER TABLE public.tasks
     ADD COLUMN IF NOT EXISTS number integer;

-- 2. Key candidate from a title: initials of up to 4 words, or the first
--    3 characters of a single word. Polish letters are transliterated.
CREATE OR REPLACE FUNCTION nokan_board_key_base(title text) RETURNS text
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
     clean text;
     words text[];
     base text := '';
     w text;
BEGIN
     clean := upper(translate(coalesce(title, ''), 'ąćęłńóśźżĄĆĘŁŃÓŚŹŻ', 'acelnoszzACELNOSZZ'));
     words := array_remove(regexp_split_to_array(regexp_replace(clean, '[^A-Z0-9]+', ' ', 'g'), ' '), '');
     IF coalesce(array_length(words, 1), 0) >= 2 THEN
          FOREACH w IN ARRAY words[1:4] LOOP
               base := base || left(w, 1);
          END LOOP;
     ELSIF coalesce(array_length(words, 1), 0) = 1 THEN
          base := left(words[1], 3);
     END IF;
     -- A key starts with a letter and has at least 2 characters
     base := regexp_replace(base, '^[0-9]+', '');
     IF length(base) < 2 THEN
          base := rpad(coalesce(nullif(base, ''), 'B'), 2, 'X');
          IF base = 'BX' THEN base := 'BRD'; END IF;
     END IF;
     RETURN left(base, 5);
END;
$$;

-- 3. First free key for a title: the candidate, then candidate + 2, 3, ...
CREATE OR REPLACE FUNCTION nokan_unique_board_key(title text, exclude_board uuid DEFAULT NULL) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
     base text := nokan_board_key_base(title);
     candidate text := base;
     n integer := 1;
BEGIN
     WHILE EXISTS (SELECT 1 FROM boards WHERE key = candidate AND (exclude_board IS NULL OR id <> exclude_board)) LOOP
          n := n + 1;
          candidate := left(base, 5 - length(n::text)) || n::text;
     END LOOP;
     RETURN candidate;
END;
$$;

-- 4. Backfill board keys, oldest boards first so they keep the shortest keys
DO $$
DECLARE
     b record;
BEGIN
     FOR b IN SELECT id, title FROM boards WHERE key IS NULL ORDER BY created_at, id LOOP
          UPDATE boards SET key = nokan_unique_board_key(b.title, b.id) WHERE id = b.id;
     END LOOP;
END;
$$;

-- 5. Backfill task numbers per board in creation order, then the counters.
--    The updated_at trigger is paused so "recently changed" orderings stay intact.
DO $$
BEGIN
     IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'set_updated_at_on_tasks' AND tgrelid = 'public.tasks'::regclass) THEN
          ALTER TABLE public.tasks DISABLE TRIGGER set_updated_at_on_tasks;
     END IF;
END;
$$;

WITH numbered AS (
     SELECT id, row_number() OVER (PARTITION BY board_id ORDER BY created_at, id) AS n
     FROM tasks
     WHERE number IS NULL
)
UPDATE tasks t SET number = numbered.n FROM numbered WHERE numbered.id = t.id;

DO $$
BEGIN
     IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'set_updated_at_on_tasks' AND tgrelid = 'public.tasks'::regclass) THEN
          ALTER TABLE public.tasks ENABLE TRIGGER set_updated_at_on_tasks;
     END IF;
END;
$$;

UPDATE boards b
SET task_counter = coalesce((SELECT max(number) FROM tasks t WHERE t.board_id = b.id), 0);

-- 6. Constraints
ALTER TABLE public.boards ALTER COLUMN key SET DEFAULT '';
ALTER TABLE public.boards ALTER COLUMN key SET NOT NULL;
ALTER TABLE public.boards DROP CONSTRAINT IF EXISTS boards_key_format;
ALTER TABLE public.boards ADD CONSTRAINT boards_key_format CHECK (key ~ '^[A-Z][A-Z0-9]{1,4}$');
CREATE UNIQUE INDEX IF NOT EXISTS boards_key_key ON public.boards (key);

ALTER TABLE public.tasks ALTER COLUMN number SET DEFAULT 0;
ALTER TABLE public.tasks ALTER COLUMN number SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_tasks_board_number ON public.tasks (board_id, number);

-- 7. New boards get a key from their title unless one is given
CREATE OR REPLACE FUNCTION nokan_assign_board_key() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
     IF NEW.key IS NULL OR NEW.key = '' THEN
          NEW.key := nokan_unique_board_key(NEW.title);
     END IF;
     RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS nokan_board_key ON boards;
CREATE TRIGGER nokan_board_key BEFORE INSERT ON boards
     FOR EACH ROW EXECUTE FUNCTION nokan_assign_board_key();

-- 8. New tasks (and tasks moved to another board) take the next number.
--    The counter update locks the board row, so concurrent inserts on one
--    board are serialized and never share a number.
CREATE OR REPLACE FUNCTION nokan_assign_task_number() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
     IF TG_OP = 'UPDATE' AND NEW.board_id IS NOT DISTINCT FROM OLD.board_id THEN
          NEW.number := OLD.number;
          RETURN NEW;
     END IF;
     UPDATE boards SET task_counter = task_counter + 1 WHERE id = NEW.board_id
     RETURNING task_counter INTO NEW.number;
     RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS nokan_task_number ON tasks;
CREATE TRIGGER nokan_task_number BEFORE INSERT OR UPDATE OF board_id, number ON tasks
     FOR EACH ROW EXECUTE FUNCTION nokan_assign_task_number();
