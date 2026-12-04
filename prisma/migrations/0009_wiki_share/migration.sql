-- Public read-only links to documentation pages.
--
-- share_token is NULL until someone deliberately shares the page; then it holds
-- a random URL-safe token (32 bytes) and /share/docs/<token> shows the page
-- without signing in. Turning sharing off clears it; a new link replaces it, so
-- the old one stops working. Runs with `prisma migrate deploy`.
ALTER TABLE public.wiki_pages ADD COLUMN IF NOT EXISTS share_token varchar(64);
CREATE UNIQUE INDEX IF NOT EXISTS wiki_pages_share_token_key ON public.wiki_pages (share_token);
