/**
 * PUT /api/users/:id/role: changes a user's role. Owners only.
 *
 * @module app/api/users/[id]/role
 */

import { NextRequest } from 'next/server';
import { withUser } from '@/server/http/route';
import { isOwner } from '@/server/auth/current-user';
import { badRequest, forbidden, notFound } from '@/server/rpc/errors';
import type { UserRole } from '@/app/types/globalTypes';

export const dynamic = 'force-dynamic';

const ROLES: readonly UserRole[] = ['OWNER', 'PROJECT_MANAGER', 'MEMBER', 'CLIENT'];

/**
 * @param request - Incoming request (JSON: { role })
 * @param context - Route params
 * @returns { success: true }
 */
export async function PUT(request: NextRequest, context: { params: Promise<{ id: string }> }) {
     return withUser('users/role', async ({ db, user }) => {
          if (!isOwner(user)) throw forbidden();
          const { id } = await context.params;
          const body = (await request.json().catch(() => null)) as { role?: unknown } | null;
          const role = body?.role as UserRole;
          if (!ROLES.includes(role)) throw badRequest(`Invalid role: ${String(body?.role)}`);
          const { count } = await db.users.updateMany({ where: { id }, data: { role } });
          if (count === 0) throw notFound('User not found');
          return { success: true };
     });
}
