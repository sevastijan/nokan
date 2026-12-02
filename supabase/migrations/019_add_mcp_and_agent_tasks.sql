-- Migration: MCP server (OAuth 2.1 for MCP clients, audit log) and agent task fields
-- Run this migration in Supabase SQL Editor

-- ---------------------------------------------------------------------------
-- 1. Agent task card fields
-- ---------------------------------------------------------------------------
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS agent_track VARCHAR(20);
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS agent_autonomy VARCHAR(20);
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS agent_goal TEXT;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS agent_context TEXT;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS definition_of_done TEXT;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS estimate_hours NUMERIC(5, 1);
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS agent_output_url TEXT;

ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_agent_track_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_agent_track_check
    CHECK (agent_track IS NULL OR agent_track IN ('sales', 'marketing', 'tech'));

ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_agent_autonomy_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_agent_autonomy_check
    CHECK (agent_autonomy IS NULL OR agent_autonomy IN ('auto', 'approval', 'human'));

ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_estimate_hours_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_estimate_hours_check
    CHECK (estimate_hours IS NULL OR (estimate_hours > 0 AND estimate_hours <= 999));

CREATE INDEX IF NOT EXISTS idx_tasks_agent_track ON tasks(board_id, agent_track) WHERE agent_track IS NOT NULL;

COMMENT ON COLUMN tasks.agent_track IS 'Agent work track: sales, marketing, tech';
COMMENT ON COLUMN tasks.agent_autonomy IS 'auto (agent does it), approval (agent drafts, human approves), human (human only)';
COMMENT ON COLUMN tasks.agent_goal IS 'Goal with a measurable metric, e.g. landing conversion from 1.2% to 2%';
COMMENT ON COLUMN tasks.agent_context IS 'Repositories, files, URLs and data the agent needs';
COMMENT ON COLUMN tasks.definition_of_done IS 'What must exist for the task to count as done';
COMMENT ON COLUMN tasks.estimate_hours IS 'Estimated effort in hours';
COMMENT ON COLUMN tasks.agent_output_url IS 'Link to the result: pull request, draft, document';

-- ---------------------------------------------------------------------------
-- 2. OAuth 2.1 for MCP clients (public clients, PKCE S256, rotating refresh)
--    Secrets are stored only as SHA-256 hex digests.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS oauth_clients (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id VARCHAR(100) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    redirect_uris TEXT[] NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS oauth_authorization_codes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code_hash VARCHAR(64) NOT NULL UNIQUE,
    client_id VARCHAR(100) NOT NULL REFERENCES oauth_clients(client_id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    redirect_uri TEXT NOT NULL,
    code_challenge VARCHAR(128) NOT NULL,
    scope VARCHAR(100) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS oauth_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    access_hash VARCHAR(64) NOT NULL UNIQUE,
    refresh_hash VARCHAR(64) NOT NULL UNIQUE,
    client_id VARCHAR(100) NOT NULL REFERENCES oauth_clients(client_id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    scope VARCHAR(100) NOT NULL,
    access_expires_at TIMESTAMPTZ NOT NULL,
    refresh_expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    last_used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_oauth_codes_user ON oauth_authorization_codes(user_id);
CREATE INDEX IF NOT EXISTS idx_oauth_tokens_user ON oauth_tokens(user_id);

-- ---------------------------------------------------------------------------
-- 3. MCP audit log (every data-changing tool call and every failure)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS mcp_audit_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    user_email VARCHAR(255),
    client_id VARCHAR(100),
    tool VARCHAR(100) NOT NULL,
    args JSONB NOT NULL DEFAULT '{}'::jsonb,
    outcome VARCHAR(20) NOT NULL CHECK (outcome IN ('ok', 'error')),
    message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mcp_audit_created ON mcp_audit_log(created_at);
CREATE INDEX IF NOT EXISTS idx_mcp_audit_user ON mcp_audit_log(user_id);

-- ---------------------------------------------------------------------------
-- 4. RLS: these tables are accessed only by the server (service role).
--    RLS on with no policies blocks the anon and authenticated keys.
-- ---------------------------------------------------------------------------
ALTER TABLE oauth_clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE oauth_authorization_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE oauth_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE mcp_audit_log ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 5. Comment source: MCP comments are written by a real user through an agent
-- ---------------------------------------------------------------------------
COMMENT ON COLUMN task_comments.source IS 'Source of the comment: user (default), api, system, mcp';
