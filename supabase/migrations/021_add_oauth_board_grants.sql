-- Migration: OAuth grants limited to one board (scope nokan:tickets)
-- Run this migration in Supabase SQL Editor
--
-- App connectors (e.g. FrostBase support) sign in with OAuth like "Sign in with
-- Google" instead of copying a board API token. The user picks a board on the
-- consent screen; the code and the token pair remember it, and the public
-- tickets API accepts the token only for that board. MCP grants keep board_id NULL.

ALTER TABLE oauth_authorization_codes ADD COLUMN IF NOT EXISTS board_id UUID REFERENCES boards(id) ON DELETE CASCADE;
ALTER TABLE oauth_tokens ADD COLUMN IF NOT EXISTS board_id UUID REFERENCES boards(id) ON DELETE CASCADE;

ALTER TABLE oauth_tokens DROP CONSTRAINT IF EXISTS oauth_tokens_tickets_board_check;
ALTER TABLE oauth_tokens ADD CONSTRAINT oauth_tokens_tickets_board_check
    CHECK (scope <> 'nokan:tickets' OR board_id IS NOT NULL);

COMMENT ON COLUMN oauth_authorization_codes.board_id IS 'Board picked on the consent screen (scope nokan:tickets); NULL for MCP';
COMMENT ON COLUMN oauth_tokens.board_id IS 'Board the grant is limited to (scope nokan:tickets); NULL for MCP';
