-- Remove the client role (NG-82). Client accounts become members; new accounts
-- default to MEMBER instead of CLIENT, which hid every team board from them.
-- The enum value CLIENT stays (Postgres cannot drop enum values in place), and the
-- unused tables submissions and board_clients stay until a later cleanup.
UPDATE users SET role = 'MEMBER' WHERE role = 'CLIENT';
ALTER TABLE users ALTER COLUMN role SET DEFAULT 'MEMBER';
UPDATE board_invitations SET role = 'MEMBER' WHERE role = 'CLIENT';
