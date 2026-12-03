import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/app/lib/supabase';
import { getSessionUser, isOwner } from '@/app/lib/server/session-user';
import type { UserRole } from '@/app/types/globalTypes';

export const dynamic = 'force-dynamic';

const ROLES: readonly UserRole[] = ['OWNER', 'PROJECT_MANAGER', 'MEMBER', 'CLIENT'];

/**
 * PUT: change a user's role. Owners only.
 * Body: { role: UserRole }
 */
export async function PUT(request: NextRequest, context: { params: Promise<{ id: string }> }) {
     const user = await getSessionUser();
     if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
     if (!isOwner(user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

     const { id } = await context.params;
     const body = (await request.json().catch(() => null)) as { role?: unknown } | null;
     const role = body?.role as UserRole;
     if (!ROLES.includes(role)) return NextResponse.json({ error: `Invalid role: ${String(body?.role)}` }, { status: 400 });

     const { error } = await getSupabaseAdmin().from('users').update({ role }).eq('id', id);
     if (error) return NextResponse.json({ error: 'Database error' }, { status: 500 });

     return NextResponse.json({ success: true });
}
