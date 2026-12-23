/**
 * Checks that what a task points at (column, recurrence column, status,
 * parent) lives on the task's own board. Board access alone does not cover
 * these: they are ids taken from the client.
 *
 * @module server/tasks/references
 */

import type { Db } from '@/server/db/client';
import { badRequest } from '@/server/rpc/errors';

/** References a task write may carry. Undefined and null are not checked. */
export interface TaskReferences {
     column_id?: unknown;
     recurrence_column_id?: unknown;
     status_id?: unknown;
     parent_id?: unknown;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * @param value - Reference from the client
 * @param what - Name for the error message
 * @returns The id, or null when the reference is not set
 * @throws RpcError 400 when the value is not a UUID
 */
function idOf(value: unknown, what: string): string | null {
     if (value === undefined || value === null || value === '') return null;
     if (typeof value !== 'string' || !UUID_RE.test(value)) throw badRequest(`Invalid ${what}`);
     return value;
}

/** Reference fields of a task, in the order they are reported. */
const REFERENCE_KEYS = ['column_id', 'recurrence_column_id', 'status_id', 'parent_id'] as const;

/** One of the reference fields of a task. */
export type TaskReferenceKey = (typeof REFERENCE_KEYS)[number];

const MESSAGES: Record<TaskReferenceKey, string> = {
     column_id: 'Column is not on the task board',
     recurrence_column_id: 'Column is not on the task board',
     status_id: 'Status is not on the task board',
     parent_id: 'Parent task is not on the task board',
};

/**
 * Lists the given references that do not belong to the board. A missing row
 * and a row of another board look the same.
 *
 * @param db - Prisma client
 * @param boardId - Board of the task
 * @param refs - References to check
 * @returns Fields pointing outside the board
 * @throws RpcError 400 when a value is not a UUID
 */
export async function referencesOffBoard(db: Db, boardId: string, refs: TaskReferences): Promise<TaskReferenceKey[]> {
     const ids = {
          column_id: idOf(refs.column_id, 'column'),
          recurrence_column_id: idOf(refs.recurrence_column_id, 'recurrence column'),
          status_id: idOf(refs.status_id, 'status'),
          parent_id: idOf(refs.parent_id, 'parent task'),
     };
     const columnIds = [...new Set([ids.column_id, ids.recurrence_column_id].filter((id): id is string => !!id))];

     const [columns, status, parent] = await Promise.all([
          columnIds.length ? db.columns.findMany({ where: { id: { in: columnIds }, board_id: boardId }, select: { id: true } }) : [],
          ids.status_id ? db.statuses.count({ where: { id: ids.status_id, board_id: boardId } }) : 1,
          ids.parent_id ? db.tasks.count({ where: { id: ids.parent_id, board_id: boardId } }) : 1,
     ]);
     const onBoard = new Set(columns.map((c) => c.id));
     const off: Record<TaskReferenceKey, boolean> = {
          column_id: !!ids.column_id && !onBoard.has(ids.column_id),
          recurrence_column_id: !!ids.recurrence_column_id && !onBoard.has(ids.recurrence_column_id),
          status_id: !status,
          parent_id: !parent,
     };
     return REFERENCE_KEYS.filter((key) => off[key]);
}

/**
 * Throws unless every given reference belongs to the board. The message is
 * the same for a missing row and a row of another board, so the call does not
 * reveal which ids exist.
 *
 * @param db - Prisma client
 * @param boardId - Board of the task
 * @param refs - References to check
 * @throws RpcError 400 for a reference outside the board
 */
export async function assertTaskReferences(db: Db, boardId: string, refs: TaskReferences): Promise<void> {
     const [first] = await referencesOffBoard(db, boardId, refs);
     if (first) throw badRequest(MESSAGES[first]);
}

/**
 * Picks the references a write changes, so that a save which only repeats the
 * stored values is not checked again.
 *
 * @param next - Fields of the write
 * @param current - Stored task
 * @returns References whose value differs from the stored one
 */
export function changedReferences(next: TaskReferences, current: TaskReferences): TaskReferences {
     const out: TaskReferences = {};
     for (const key of REFERENCE_KEYS) {
          if (next[key] !== undefined && next[key] !== current[key]) out[key] = next[key];
     }
     return out;
}
