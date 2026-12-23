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
     const columnIds = [...new Set([idOf(refs.column_id, 'column'), idOf(refs.recurrence_column_id, 'recurrence column')].filter((id): id is string => !!id))];
     const statusId = idOf(refs.status_id, 'status');
     const parentId = idOf(refs.parent_id, 'parent task');

     const [columns, status, parent] = await Promise.all([
          columnIds.length ? db.columns.count({ where: { id: { in: columnIds }, board_id: boardId } }) : 0,
          statusId ? db.statuses.count({ where: { id: statusId, board_id: boardId } }) : 1,
          parentId ? db.tasks.count({ where: { id: parentId, board_id: boardId } }) : 1,
     ]);
     if (columns !== columnIds.length) throw badRequest('Column is not on the task board');
     if (!status) throw badRequest('Status is not on the task board');
     if (!parent) throw badRequest('Parent task is not on the task board');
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
     for (const key of ['column_id', 'recurrence_column_id', 'status_id', 'parent_id'] as const) {
          if (next[key] !== undefined && next[key] !== current[key]) out[key] = next[key];
     }
     return out;
}
