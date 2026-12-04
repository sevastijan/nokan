/**
 * Human-readable task keys such as `NG-12`: the board key, a dash and the
 * task's per-board number. Shared by the server (RPC, MCP) and the UI.
 *
 * @module lib/task-key
 */

/** Board key: a letter, then letters or digits, 2-5 characters in total. */
export const BOARD_KEY_RE = /^[A-Z][A-Z0-9]{1,4}$/;

/** Full task key, e.g. `NG-12`. Case-insensitive on input. */
const TASK_KEY_RE = /^([A-Z][A-Z0-9]{1,4})-([1-9][0-9]{0,8})$/i;

/** Parsed task key. */
export interface ParsedTaskKey {
     /** Board key, upper case. */
     boardKey: string;
     /** Task number on the board. */
     number: number;
}

/**
 * Builds a task key.
 *
 * @param boardKey - Board key, e.g. `NG`
 * @param number - Task number on the board
 * @returns Key such as `NG-12`, or null when either part is missing
 * @example formatTaskKey('NG', 12) // 'NG-12'
 */
export function formatTaskKey(boardKey: string | null | undefined, number: number | null | undefined): string | null {
     if (!boardKey || !number) return null;
     return `${boardKey}-${number}`;
}

/**
 * Parses a task key.
 *
 * @param value - Text that may be a task key
 * @returns Board key and number, or null when the text is not a task key
 * @example parseTaskKey('ng-12') // { boardKey: 'NG', number: 12 }
 */
export function parseTaskKey(value: string | null | undefined): ParsedTaskKey | null {
     const match = TASK_KEY_RE.exec((value ?? '').trim());
     if (!match) return null;
     return { boardKey: match[1].toUpperCase(), number: Number(match[2]) };
}

/**
 * Normalizes and validates a board key typed by a user.
 *
 * @param value - Raw input
 * @returns Upper-case key, or null when it does not match {@link BOARD_KEY_RE}
 */
export function normalizeBoardKey(value: string | null | undefined): string | null {
     const key = (value ?? '').trim().toUpperCase();
     return BOARD_KEY_RE.test(key) ? key : null;
}
