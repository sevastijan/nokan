-- Several AI agents in documentation comments (@Midas, @Calliope).
--
-- mentioned_agents lists the agents a human comment tags; handled_agents the
-- ones that have answered in the thread since. A mention waits for agent X
-- while X is in mentioned_agents and not in handled_agents, so each agent has
-- its own queue. mentions_agent / agent_handled_at stay as the summary
-- (any agent tagged / every tagged agent answered) and keep the partial index
-- idx_wiki_comments_agent_pending useful. agent names the agent that wrote an
-- MCP reply (NULL for older replies, which were Midas's).
-- Runs with `prisma migrate deploy`.
ALTER TABLE public.wiki_comments ADD COLUMN IF NOT EXISTS mentioned_agents text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.wiki_comments ADD COLUMN IF NOT EXISTS handled_agents text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.wiki_comments ADD COLUMN IF NOT EXISTS agent varchar(40);

-- Every mention so far was @Midas.
UPDATE public.wiki_comments SET mentioned_agents = '{midas}' WHERE mentions_agent AND mentioned_agents = '{}';
UPDATE public.wiki_comments SET handled_agents = '{midas}' WHERE mentions_agent AND agent_handled_at IS NOT NULL AND handled_agents = '{}';
UPDATE public.wiki_comments SET agent = 'midas' WHERE source = 'mcp' AND agent IS NULL;
