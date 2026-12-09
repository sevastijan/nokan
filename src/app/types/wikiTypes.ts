export interface WikiPage {
  id: string;
  title: string;
  content?: unknown;
  icon?: string | null;
  parent_id?: string | null;
  sort_order: number;
  created_by?: string | null;
  updated_by?: string | null;
  created_at?: string;
  board_id?: string | null;
  /** Token of the public read-only link; null when the page is not shared. */
  share_token?: string | null;
  updated_at?: string;
  children?: WikiPage[];
}

/** Comment on a documentation page; replies point to their thread's root. */
export interface WikiComment {
  id: string;
  page_id: string;
  parent_id: string | null;
  content: string;
  /** Passage of the page the thread is about (roots only). */
  quote: string | null;
  /** BlockNote block the thread is pinned to (roots only); null for the whole page. */
  block_id: string | null;
  /** 'user' (written in Nokan) or 'mcp' (written by the AI agent). */
  source: string;
  /** Any agent tagged (summary of mentioned_agents). */
  mentions_agent: boolean;
  /** Set once every tagged agent has answered in the thread. */
  agent_handled_at: string | null;
  /** Agents tagged in this comment (ids, e.g. "midas", "calliope"). */
  mentioned_agents: string[];
  /** Tagged agents that have answered since. */
  handled_agents: string[];
  /** Agent that wrote an MCP reply (source "mcp"); null for human comments. */
  agent: string | null;
  resolved_at: string | null;
  created_at: string;
  author: { id: string | null; name: string; avatar_url: string | null };
}
