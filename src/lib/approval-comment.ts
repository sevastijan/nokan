/**
 * Reads an agent's "Do akceptacji:" comment as three parts, so a decision can be made
 * without opening the task: what is ready, how to check it and what was not checked.
 *
 * @module lib/approval-comment
 */

/** Marker that starts a comment asking for acceptance. */
const APPROVAL_MARKER = /^[\s*_#>]*do akceptacji\s*[*_]*\s*:?\s*[*_]*\s*/i;
/** Heading of the steps to check. */
const CHECK_HEADING = /^[\s*_#>]*(sprawdź|sprawdz|jak sprawdzić|co sprawdzić|do sprawdzenia)\s*[*_]*\s*:\s*[*_]*\s*(.*)$/i;
/** Heading of the gaps the agent admits. */
const GAP_HEADING = /^[\s*_#>]*(niesprawdzone|nie sprawdziłem|nie sprawdzone|nie sprawdzono|czego nie sprawdziłem|czego agent nie sprawdził|nie sprawdziłam)\s*[*_]*\s*:\s*[*_]*\s*(.*)$/i;
/** Bullet or number in front of a list item. */
const LIST_MARK = /^\s*(?:[-*•]|\d+[.)])\s+/;

/** Parts of an approval comment, as plain text. */
export interface ApprovalSummary {
     /** What is ready. */
     ready: string;
     /** Steps to check the result, in order. */
     checks: string[];
     /** What the agent did not check; null when the agent did not say. */
     gap: string | null;
}

/** Comment fields needed to find the approval request. */
export interface CommentLike {
     content: string;
     created_at?: string | null;
}

/**
 * Turns simple markdown into readable plain text. The result is rendered as text, never as HTML.
 *
 * @param value - Markdown fragment.
 * @returns Plain text.
 */
export function plainText(value: string): string {
     return value
          .replace(/!?\[([^\]]*)\]\(([^)]+)\)/g, '$1')
          .replace(/(\*\*|__|`)/g, '')
          .replace(/^#{1,6}\s+/gm, '')
          .trim();
}

/**
 * Newest comment that asks for acceptance.
 *
 * @param comments - Comments of the task, in any order.
 * @returns The comment, or null.
 */
export function findApprovalComment<T extends CommentLike>(comments: T[]): T | null {
     return comments.filter((c) => APPROVAL_MARKER.test(c.content)).reduce<T | null>((best, c) => (!best || String(c.created_at ?? '') >= String(best.created_at ?? '') ? c : best), null);
}

/**
 * Splits an approval comment into its parts. Comments in the old format, without the
 * "Sprawdź:" and "Niesprawdzone:" sections, are returned whole as `ready`.
 *
 * @param content - Comment content in markdown.
 * @returns The parts.
 */
export function parseApprovalComment(content: string): ApprovalSummary {
     const parts = { ready: [] as string[], checks: [] as string[], gap: [] as string[] };
     let current: keyof typeof parts = 'ready';
     let hasGap = false;
     for (const line of content.replace(APPROVAL_MARKER, '').split(/\r?\n/)) {
          const check = line.match(CHECK_HEADING);
          const gap = line.match(GAP_HEADING);
          if (check || gap) {
               current = check ? 'checks' : 'gap';
               hasGap ||= !!gap;
               const rest = (check ?? gap)![2];
               if (rest.trim()) parts[current].push(rest);
               continue;
          }
          parts[current].push(line);
     }
     return {
          ready: plainText(parts.ready.join('\n')),
          checks: parts.checks.map((l) => plainText(l.replace(LIST_MARK, ''))).filter(Boolean),
          gap: hasGap ? plainText(parts.gap.map((l) => l.replace(LIST_MARK, '')).join('\n')) || null : null,
     };
}
