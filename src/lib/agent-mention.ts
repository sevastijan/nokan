/**
 * Mentions of the AI agent in comments. People tag the agent by name
 * (`@Midas`); a tagged comment waits for the agent until it answers in the
 * thread through MCP.
 *
 * @module lib/agent-mention
 */

/** Name people use to tag the agent. */
export const AGENT_NAME = 'Midas';

/** Handle inserted by the comment box, e.g. "@Midas". */
export const AGENT_HANDLE = `@${AGENT_NAME}`;

const MENTION_RE = new RegExp(`(^|[^\\p{L}\\p{N}_@])@${AGENT_NAME}(?![\\p{L}\\p{N}_])`, 'iu');

/**
 * Tells whether a text tags the agent.
 *
 * @param text - Comment text
 * @returns True for "@Midas" as a separate word (any letter case)
 * @example mentionsAgent('@midas, zerknij') // true
 * @example mentionsAgent('mail@midas.pl') // false
 */
export function mentionsAgent(text: string): boolean {
     return MENTION_RE.test(text);
}
