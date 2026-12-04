-- Comments pinned to a place on the page.
--
-- block_id is the BlockNote block (paragraph, heading, list item, image,
-- table...) a thread is about; NULL for comments on the page as a whole. The
-- block may later be deleted: the thread then stays, shown as "fragment
-- usunięty". Runs with `prisma migrate deploy`.
ALTER TABLE public.wiki_comments ADD COLUMN IF NOT EXISTS block_id varchar(64);
