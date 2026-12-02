-- Migration: external reference on tasks (idempotent ticket intake from other systems)
-- Run this migration in Supabase SQL Editor
--
-- A ticket created through the public API may carry the id it has in the system
-- that sent it (e.g. a FrostBase support ticket). The pair (external_source,
-- external_id) is unique per board, so a sender that retries after a timeout
-- gets the same ticket back instead of a duplicate.

ALTER TABLE tasks ADD COLUMN IF NOT EXISTS external_source VARCHAR(50);
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS external_id VARCHAR(200);

ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_external_ref_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_external_ref_check
    CHECK ((external_source IS NULL) = (external_id IS NULL));

CREATE UNIQUE INDEX IF NOT EXISTS idx_tasks_external_ref
    ON tasks(board_id, external_source, external_id)
    WHERE external_id IS NOT NULL;

COMMENT ON COLUMN tasks.external_source IS 'System that created the ticket through the public API, e.g. frostbase';
COMMENT ON COLUMN tasks.external_id IS 'Ticket id in the external system; unique per board together with external_source';
