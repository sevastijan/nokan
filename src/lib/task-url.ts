/**
 * Address of the task page.
 *
 * @module lib/task-url
 */

/**
 * Builds the path of a task's own page.
 *
 * @param boardId - Board the task belongs to.
 * @param taskRef - Task key (NG-12) when the task has one, otherwise its id.
 * @returns Path such as `/board/<boardId>/task/NG-12`.
 */
export function taskPath(boardId: string, taskRef: string): string {
     return `/board/${encodeURIComponent(boardId)}/task/${encodeURIComponent(taskRef)}`;
}

/**
 * Session storage key under which a board keeps its scroll position while a task page is open.
 *
 * @param boardId - Board id.
 * @returns Storage key.
 */
export function boardScrollKey(boardId: string): string {
     return `nokan:board-scroll:${boardId}`;
}
