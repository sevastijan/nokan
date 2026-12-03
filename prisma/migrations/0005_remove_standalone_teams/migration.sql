-- Remove standalone teams (port of supabase/migrations/024_remove_standalone_teams.sql).
-- Board access is only: board owner, or a member of the board's own team (teams.board_id).
-- Members reached through team_boards or extra teams of the same board are copied into
-- the board's team first, so nobody loses access.
-- Idempotent: production may already have run 024 on Supabase before the dump.

DO $$
BEGIN
    IF to_regclass('public.team_boards') IS NOT NULL THEN
        -- 1. Every board with a team_boards link gets its own team if it lacks one.
        INSERT INTO teams (board_id, name)
        SELECT DISTINCT tb.board_id, coalesce(b.title, 'Team')
        FROM team_boards tb
        JOIN boards b ON b.id = tb.board_id
        WHERE NOT EXISTS (SELECT 1 FROM teams t WHERE t.board_id = tb.board_id);
    END IF;

    -- 2. Canonical team per board: the oldest one.
    CREATE TEMP TABLE board_team ON COMMIT DROP AS
    SELECT DISTINCT ON (board_id) board_id, id AS team_id
    FROM teams
    WHERE board_id IS NOT NULL
    ORDER BY board_id, created_at NULLS LAST, id;

    IF to_regclass('public.team_boards') IS NOT NULL THEN
        -- 3. Members of teams linked through team_boards join the board's team.
        INSERT INTO team_members (team_id, user_id)
        SELECT bt.team_id, tm.user_id
        FROM team_boards tb
        JOIN team_members tm ON tm.team_id = tb.team_id
        JOIN board_team bt ON bt.board_id = tb.board_id
        WHERE tm.user_id IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM team_members x WHERE x.team_id = bt.team_id AND x.user_id = tm.user_id)
        GROUP BY bt.team_id, tm.user_id;
    END IF;

    -- 4. Merge duplicate teams of the same board into the canonical one.
    INSERT INTO team_members (team_id, user_id)
    SELECT bt.team_id, tm.user_id
    FROM teams t
    JOIN board_team bt ON bt.board_id = t.board_id AND bt.team_id <> t.id
    JOIN team_members tm ON tm.team_id = t.id
    WHERE tm.user_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM team_members x WHERE x.team_id = bt.team_id AND x.user_id = tm.user_id)
    GROUP BY bt.team_id, tm.user_id;

    -- 5. Drop the links, the duplicate teams and the standalone teams.
    DROP TABLE IF EXISTS team_boards;

    DELETE FROM team_members
    WHERE team_id IN (
        SELECT t.id FROM teams t
        LEFT JOIN board_team bt ON bt.team_id = t.id
        WHERE bt.team_id IS NULL
    );

    DELETE FROM teams t
    WHERE NOT EXISTS (SELECT 1 FROM board_team bt WHERE bt.team_id = t.id);

    DROP TABLE board_team;
END $$;

-- 6. One team per board from now on.
CREATE UNIQUE INDEX IF NOT EXISTS idx_teams_board_id_unique ON teams (board_id);
