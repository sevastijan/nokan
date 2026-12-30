/**
 * Who may do what in an outreach space. Access comes only from membership
 * (outreach_members); a Nokan OWNER counts as admin of every space, so the
 * owner can create spaces and hand out roles. Nobody else sees the module.
 *
 * @module server/outreach/access
 */

import type { Db, DbOrTx } from '@/server/db/client';
import type { CurrentUser } from '@/server/auth/current-user';
import { isOwner } from '@/server/auth/current-user';
import { badRequest, forbidden, notFound } from '@/server/rpc/errors';

/** Role in an outreach space, from the weakest. */
export type OutreachRole = 'viewer' | 'sender' | 'admin';

/** Rank of each role, for "at least" checks. */
const RANK: Record<OutreachRole, number> = { viewer: 0, sender: 1, admin: 2 };

/** Roles a member can hold. */
export const OUTREACH_ROLES: readonly OutreachRole[] = ['viewer', 'sender', 'admin'];

/**
 * @param value - Anything.
 * @returns Whether it is a valid role.
 */
export function isOutreachRole(value: unknown): value is OutreachRole {
     return typeof value === 'string' && (OUTREACH_ROLES as readonly string[]).includes(value);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Checks an id from the client before it reaches a query.
 *
 * @param value - Anything the client sent.
 * @param what - Name for the error message.
 * @returns The id.
 * @throws 400 when it is not a UUID.
 */
export function requireId(value: unknown, what = 'id'): string {
     if (typeof value !== 'string' || !UUID_RE.test(value)) throw badRequest(`Invalid ${what}`);
     return value;
}

/**
 * The caller's role in a space.
 *
 * @param db - Prisma client.
 * @param user - Caller.
 * @param workspaceId - Space.
 * @returns The role, or null for non-members.
 */
export async function outreachRoleOf(db: Db, user: CurrentUser, workspaceId: string): Promise<OutreachRole | null> {
     if (isOwner(user)) return 'admin';
     const row = await db.outreach_members.findUnique({ where: { workspace_id_user_id: { workspace_id: workspaceId, user_id: user.id } }, select: { role: true } });
     return row && isOutreachRole(row.role) ? row.role : null;
}

/**
 * Throws unless the caller holds at least `min` in the space. Non-members get
 * 404, so the existence of a space does not leak.
 *
 * @param db - Prisma client.
 * @param user - Caller.
 * @param workspaceId - Space.
 * @param min - Weakest role allowed.
 * @returns The caller's role.
 */
export async function assertOutreachRole(db: Db, user: CurrentUser, workspaceId: string, min: OutreachRole): Promise<OutreachRole> {
     requireId(workspaceId, 'mailing space id');
     const role = await outreachRoleOf(db, user, workspaceId);
     if (!role) throw notFound('Mailing space not found');
     if (RANK[role] < RANK[min]) throw forbidden('Your role in this mailing space does not allow this');
     return role;
}

/**
 * Whether the caller may open the outreach module at all (menu entry).
 *
 * @param db - Prisma client.
 * @param user - Caller.
 * @returns True for owners and members of any space.
 */
export async function hasOutreachAccess(db: Db, user: CurrentUser): Promise<boolean> {
     if (isOwner(user)) return true;
     return (await db.outreach_members.count({ where: { user_id: user.id } })) > 0;
}

/**
 * Writes an audit entry for a change in a space.
 *
 * @param db - Prisma client or an open transaction.
 * @param workspaceId - Space.
 * @param userId - Who did it (null for the system, e.g. the scheduler).
 * @param action - Dotted action name, e.g. "member.added".
 * @param details - Extra data (never secrets).
 */
export async function auditOutreach(db: DbOrTx, workspaceId: string, userId: string | null, action: string, details: Record<string, unknown> = {}): Promise<void> {
     await db.outreach_audit_log.create({ data: { workspace_id: workspaceId, user_id: userId, action, details: details as object } });
}
