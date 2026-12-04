-- Comments on documentation pages (board docs and the workspace wiki).
--
-- A thread is a root comment (parent_id NULL) with its replies. A root may quote
-- the passage it is about. mentions_agent marks a human comment that tags the AI
-- agent (@Midas); agent_handled_at is set when the agent answers in the thread
-- through MCP, so agents can ask for the mentions still waiting for them.
-- source: 'user' (UI) or 'mcp' (agent). Runs with `prisma migrate deploy`.
CREATE TABLE IF NOT EXISTS public.wiki_comments (
     id               uuid        NOT NULL DEFAULT gen_random_uuid(),
     page_id          uuid        NOT NULL,
     parent_id        uuid,
     user_id          uuid,
     content          text        NOT NULL,
     quote            text,
     source           varchar(20) NOT NULL DEFAULT 'user',
     mentions_agent   boolean     NOT NULL DEFAULT false,
     agent_handled_at timestamptz,
     resolved_at      timestamptz,
     created_at       timestamptz NOT NULL DEFAULT now(),
     updated_at       timestamptz NOT NULL DEFAULT now(),
     CONSTRAINT wiki_comments_pkey PRIMARY KEY (id),
     CONSTRAINT wiki_comments_page_id_fkey FOREIGN KEY (page_id) REFERENCES public.wiki_pages(id) ON DELETE CASCADE,
     CONSTRAINT wiki_comments_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.wiki_comments(id) ON DELETE CASCADE,
     CONSTRAINT wiki_comments_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_wiki_comments_page ON public.wiki_comments USING btree (page_id, created_at);
CREATE INDEX IF NOT EXISTS idx_wiki_comments_parent ON public.wiki_comments USING btree (parent_id);
-- Mentions still waiting for the agent (small, scanned on every agent check).
CREATE INDEX IF NOT EXISTS idx_wiki_comments_agent_pending ON public.wiki_comments USING btree (created_at)
     WHERE mentions_agent AND agent_handled_at IS NULL;
