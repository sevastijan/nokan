import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/lib/auth';
import { getSupabaseAdmin } from '@/app/lib/supabase';
import type { UserRole } from '@/app/types/globalTypes';

/**
 * The signed-in user as stored in the database.
 */
export interface SessionUser {
     id: string;
     email: string;
     role: UserRole | null;
}

/**
 * Resolves the NextAuth session to the database user.
 *
 * @returns The user, or null when nobody is signed in or the account does not exist.
 */
export async function getSessionUser(): Promise<SessionUser | null> {
     const session = await getServerSession(authOptions);
     const email = session?.user?.email;
     if (!email) return null;

     const { data } = await getSupabaseAdmin().from('users').select('id, email, role').eq('email', email).maybeSingle();
     if (!data) return null;

     return { id: String(data.id), email: data.email, role: (data.role as UserRole | null) ?? null };
}

/**
 * Whether the user may change workspace-wide settings and roles.
 *
 * @param user - The signed-in user.
 * @returns True for owners.
 */
export function isOwner(user: SessionUser | null): boolean {
     return user?.role === 'OWNER';
}
