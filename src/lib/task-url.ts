/**
 * Addresses of task pages.
 *
 * A task with a key has one short, canonical address: `/t/NG-12`. Task keys are
 * unique across Nokan (unique board key + per-board number), so the key alone
 * finds the task and its board. The board-scoped address
 * `/board/<boardId>/task/<id>` stays for tasks referenced by id and for old links.
 *
 * @module lib/task-url
 */

import { parseTaskKey } from './task-key';

/** Path prefix of short task links. */
export const SHORT_TASK_PREFIX = '/t/';

/**
 * Builds the short path of a task from its key.
 *
 * @param key - Task key, any case, e.g. `ng-12`.
 * @returns Path such as `/t/NG-12`, or null when the text is not a task key.
 * @example shortTaskPath('ng-12') // '/t/NG-12'
 */
export function shortTaskPath(key: string | null | undefined): string | null {
     const parsed = parseTaskKey(key);
     return parsed ? `${SHORT_TASK_PREFIX}${parsed.boardKey}-${parsed.number}` : null;
}

/**
 * Builds the path of a task's own page: the short `/t/<key>` when a key is given,
 * otherwise the board-scoped address with the task id.
 *
 * @param boardId - Board the task belongs to (used only without a key).
 * @param taskRef - Task key (NG-12) when the task has one, otherwise its id.
 * @returns Path such as `/t/NG-12` or `/board/<boardId>/task/<taskId>`.
 * @example taskPath('b1', 'NG-12') // '/t/NG-12'
 * @example taskPath('b1', '7f3c...') // '/board/b1/task/7f3c...'
 */
export function taskPath(boardId: string, taskRef: string): string {
     return shortTaskPath(taskRef) ?? `/board/${encodeURIComponent(boardId)}/task/${encodeURIComponent(taskRef)}`;
}

/**
 * Absolute task link for messages that leave the app (e-mail, Slack, MCP).
 *
 * @param appUrl - Origin of the app, with or without a trailing slash.
 * @param boardId - Board the task belongs to.
 * @param taskRef - Task key when known, otherwise the task id.
 * @returns URL such as `https://nokan.nkdlab.space/t/NG-12`.
 */
export function taskUrl(appUrl: string, boardId: string, taskRef: string): string {
     return `${appUrl.replace(/\/+$/, '')}${taskPath(boardId, taskRef)}`;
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
