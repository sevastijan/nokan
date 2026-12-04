-- Backfill: tasks sitting in a done column must be completed.
--
-- Until the MCP move_task and the public API learnt to carry the completed flag
-- with a column move, a task moved into a done column there kept completed = false,
-- so it still counted as open in "Your Tasks" and personal stats.
--
-- "Done column" uses the same name rule as getColumnRole() in src/lib/dashboard.ts:
-- gotowe | done | zrobione | complete | zakończ (case-insensitive). As with a move,
-- a story with open subtasks is left as it is. Idempotent; runs automatically with
-- `prisma migrate deploy` on each deploy.
UPDATE public.tasks t
SET completed = true
FROM public.columns c
WHERE c.id = t.column_id
  AND t.completed = false
  AND c.title ~* '(gotowe|done|zrobione|complete|zakończ)'
  AND NOT (
       t.type = 'story'
       AND EXISTS (SELECT 1 FROM public.tasks s WHERE s.parent_id = t.id AND s.completed = false)
  );
