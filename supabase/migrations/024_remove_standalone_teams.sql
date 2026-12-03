-- Remove standalone teams (Team Management page, team_boards links).
-- Board access is now only: board owner, or a member of the board's own team
-- (teams.board_id). Nobody loses access: members reached through team_boards
-- or through extra teams of the same board are copied into the board's team.
-- Run inside a transaction; review the counts printed by the final SELECT.

BEGIN;

-- 1. Every board that has a team_boards link gets its own team if it lacks one.
INSERT INTO teams (board_id, name)
SELECT DISTINCT tb.board_id, b.title
FROM team_boards tb
JOIN boards b ON b.id = tb.board_id
WHERE NOT EXISTS (SELECT 1 FROM teams t WHERE t.board_id = tb.board_id);

-- 2. Canonical team per board: the oldest one.
CREATE TEMP TABLE board_team ON COMMIT DROP AS
SELECT DISTINCT ON (board_id) board_id, id AS team_id
FROM teams
WHERE board_id IS NOT NULL
ORDER BY board_id, created_at NULLS LAST, id;

-- 3. Copy members of teams linked through team_boards into the board's team.
INSERT INTO team_members (team_id, user_id)
SELECT bt.team_id, tm.user_id
FROM team_boards tb
JOIN team_members tm ON tm.team_id = tb.team_id
JOIN board_team bt ON bt.board_id = tb.board_id
WHERE tm.user_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- 4. Merge duplicate teams of the same board into the canonical one.
INSERT INTO team_members (team_id, user_id)
SELECT bt.team_id, tm.user_id
FROM teams t
JOIN board_team bt ON bt.board_id = t.board_id AND bt.team_id <> t.id
JOIN team_members tm ON tm.team_id = t.id
WHERE tm.user_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- 5. Drop the links, the duplicate teams and the standalone teams.
DROP TABLE team_boards;

DELETE FROM team_members
WHERE team_id IN (
     SELECT t.id FROM teams t
     LEFT JOIN board_team bt ON bt.team_id = t.id
     WHERE bt.team_id IS NULL
);

DELETE FROM teams t
WHERE NOT EXISTS (SELECT 1 FROM board_team bt WHERE bt.team_id = t.id);

-- 6. One team per board from now on.
CREATE UNIQUE INDEX IF NOT EXISTS idx_teams_board_id_unique ON teams (board_id);

SELECT
     (SELECT count(*) FROM teams) AS teams_left,
     (SELECT count(*) FROM teams WHERE board_id IS NULL) AS teams_without_board,
     (SELECT count(*) FROM team_members) AS memberships_left;

COMMIT;
