-- Options of a page's public link (all off by default).
--
-- share_expires_at        link stops working after this time (NULL = never)
-- share_password_hash     bcrypt hash; visitors must enter the password
-- share_include_children  subpages are readable through the same link
-- share_allow_indexing    search engines may index the page (default: noindex)
-- share_allow_embed       the page may be shown in an <iframe> on other sites
-- share_views / share_last_viewed_at   simple view counter for the owner
-- wiki_share_recipients   addresses the link was e-mailed to from Nokan
-- Runs with `prisma migrate deploy`.
ALTER TABLE public.wiki_pages
     ADD COLUMN IF NOT EXISTS share_expires_at timestamptz,
     ADD COLUMN IF NOT EXISTS share_password_hash text,
     ADD COLUMN IF NOT EXISTS share_include_children boolean NOT NULL DEFAULT false,
     ADD COLUMN IF NOT EXISTS share_allow_indexing boolean NOT NULL DEFAULT false,
     ADD COLUMN IF NOT EXISTS share_allow_embed boolean NOT NULL DEFAULT false,
     ADD COLUMN IF NOT EXISTS share_views integer NOT NULL DEFAULT 0,
     ADD COLUMN IF NOT EXISTS share_last_viewed_at timestamptz;

CREATE TABLE IF NOT EXISTS public.wiki_share_recipients (
     id         uuid         NOT NULL DEFAULT gen_random_uuid(),
     page_id    uuid         NOT NULL,
     email      varchar(255) NOT NULL,
     sent_by    uuid,
     sent_at    timestamptz  NOT NULL DEFAULT now(),
     CONSTRAINT wiki_share_recipients_pkey PRIMARY KEY (id),
     CONSTRAINT wiki_share_recipients_page_id_fkey FOREIGN KEY (page_id) REFERENCES public.wiki_pages(id) ON DELETE CASCADE,
     CONSTRAINT wiki_share_recipients_sent_by_fkey FOREIGN KEY (sent_by) REFERENCES public.users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_wiki_share_recipients_page ON public.wiki_share_recipients USING btree (page_id, sent_at DESC);
