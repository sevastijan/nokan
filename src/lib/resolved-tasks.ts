/**
 * Tasks whose key was already matched to an id in this visit. Moving between cards
 * of an open board then needs no question to the server and shows no loading screen.
 *
 * @module lib/resolved-tasks
 */

/** Task found for a key. */
export interface ResolvedTask {
     taskId: string;
     boardId: string;
}

const known = new Map<string, ResolvedTask>();

/**
 * Remembers a task the user can open.
 *
 * @param key - Task key, e.g. `NG-12`.
 * @param task - Its id and board.
 */
export function rememberTask(key: string, task: ResolvedTask): void {
     known.set(key.toUpperCase(), task);
}

/**
 * @param key - Task key.
 * @returns The task, or null when it has not been seen in this visit.
 */
export function recallTask(key: string | null): ResolvedTask | null {
     return key ? (known.get(key.toUpperCase()) ?? null) : null;
}
