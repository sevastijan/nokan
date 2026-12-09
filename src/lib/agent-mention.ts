/**
 * Mentions of AI agents in comments. People tag an agent by name (`@Midas`,
 * `@Calliope`); a tagged comment waits for that agent until it answers in the
 * thread through MCP. Each agent has its own queue of waiting mentions.
 *
 * @module lib/agent-mention
 */

/** An AI agent people can tag in comments. */
export interface Agent {
     /** Stable id stored in the database (lowercase). */
     id: string;
     /** Name people type after "@". */
     name: string;
     /** What the agent does, shown in the comment box suggestion. */
     hint: string;
}

/** Agents known to Nokan, in the order the comment box offers them. */
export const AGENTS = [
     { id: 'midas', name: 'Midas', hint: 'agent AI: kod, analityka, plan' },
     { id: 'calliope', name: 'Calliope', hint: 'agent AI: treści i teksty' },
] as const satisfies readonly Agent[];

/** Id of a known agent. */
export type AgentId = (typeof AGENTS)[number]['id'];

/** Agent ids, e.g. for an MCP enum. */
export const AGENT_IDS = AGENTS.map((a) => a.id) as unknown as readonly [AgentId, ...AgentId[]];

/** Agent assumed when a caller does not say which one it is (keeps the original @Midas flow). */
export const DEFAULT_AGENT: AgentId = 'midas';

/** Name of the default agent. */
export const AGENT_NAME = 'Midas';

/** Handle of the default agent, e.g. "@Midas". */
export const AGENT_HANDLE = `@${AGENT_NAME}`;

/**
 * "@Name" as a separate word: not inside an e-mail or a longer word.
 *
 * @param name - Agent name
 * @returns Case-insensitive Unicode regex
 */
function mentionRe(name: string): RegExp {
     return new RegExp(`(^|[^\\p{L}\\p{N}_@])@${name}(?![\\p{L}\\p{N}_])`, 'iu');
}

const MENTION_RES = AGENTS.map((a) => ({ id: a.id as AgentId, re: mentionRe(a.name) }));

/**
 * Handle of an agent.
 *
 * @param agent - Agent id
 * @returns "@Name"
 * @example agentHandle('calliope') // "@Calliope"
 */
export function agentHandle(agent: AgentId): string {
     return `@${agentName(agent)}`;
}

/**
 * Display name of an agent; unknown or missing ids fall back to the default agent
 * (agent replies written before agents were told apart are Midas's).
 *
 * @param agent - Agent id
 * @returns Agent name
 */
export function agentName(agent: string | null | undefined): string {
     return AGENTS.find((a) => a.id === agent)?.name ?? AGENT_NAME;
}

/**
 * Finds an agent by id or name, ignoring case and a leading "@".
 *
 * @param value - "calliope", "Calliope" or "@Calliope"
 * @returns The agent id, or null when unknown
 */
export function findAgent(value: string | null | undefined): AgentId | null {
     const key = value?.trim().replace(/^@/, '').toLowerCase();
     if (!key) return null;
     return AGENTS.find((a) => a.id === key || a.name.toLowerCase() === key)?.id ?? null;
}

/**
 * Agents tagged in a text, in registry order.
 *
 * @param text - Comment text
 * @returns Ids of the agents mentioned as separate words (any letter case)
 * @example mentionedAgents('@Calliope i @midas, zerknijcie') // ['midas', 'calliope']
 * @example mentionedAgents('mail@midas.pl') // []
 */
export function mentionedAgents(text: string): AgentId[] {
     return MENTION_RES.filter((m) => m.re.test(text)).map((m) => m.id);
}

/**
 * Tells whether a text tags an agent.
 *
 * @param text - Comment text
 * @param agent - This agent only (default: any agent)
 * @returns True when the agent (or any agent) is mentioned
 * @example mentionsAgent('@midas, zerknij') // true
 * @example mentionsAgent('@Calliope', 'midas') // false
 */
export function mentionsAgent(text: string, agent?: AgentId): boolean {
     const found = mentionedAgents(text);
     return agent ? found.includes(agent) : found.length > 0;
}

/**
 * Agents mentioned in a comment that have not answered yet.
 *
 * @param c - Comment with its mention state
 * @returns Ids of agents still awaited
 */
export function waitingAgents(c: { mentioned_agents?: string[] | null; handled_agents?: string[] | null }): string[] {
     const handled = new Set(c.handled_agents ?? []);
     return (c.mentioned_agents ?? []).filter((a) => !handled.has(a));
}
