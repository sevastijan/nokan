/**
 * CRM access checks for OAuth grants of scope nokan:leads.
 *
 * @module lib/oauth/crm-access
 */

import { getDb } from '@/server/db/client';

/**
 * Whether the user may let an app create CRM leads: the CRM is shared by the
 * whole workspace, so only an OWNER can grant (and keep) lead intake.
 *
 * @param userId - User to check
 * @returns True for a workspace owner
 */
export async function userIsWorkspaceOwner(userId: string): Promise<boolean> {
     const user = await getDb().users.findUnique({ where: { id: userId }, select: { role: true } });
     return user?.role === 'OWNER';
}
