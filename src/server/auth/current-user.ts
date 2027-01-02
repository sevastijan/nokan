import { AsyncLocalStorage } from 'node:async_hooks';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/lib/auth';
import { getDb } from '@/server/db/client';
import type { UserRole } from '@/app/types/globalTypes';

/**
 * The signed-in user as the server knows it.
 */
export interface CurrentUser {
     id: string;
     email: string;
     name: string | null;
     role: UserRole | null;
}

/**
 * Lets tests and server-to-server code run a block as a given user without a
 * NextAuth session. Nothing in a request path sets it, so a browser cannot.
 */
const actingUser = new AsyncLocalStorage<CurrentUser | null>();

/**
 * Runs `fn` with `user` as the current user.
 *
 * @param user - The user to act as, or null for an anonymous call.
 * @param fn - Work to run.
 * @returns Whatever `fn` returns.
 */
export function runAsUser<T>(user: CurrentUser | null, fn: () => T): T {
     return actingUser.run(user, fn);
}

/**
 * Resolves the current user: the one set by runAsUser, else the NextAuth session
 * matched to a row in `users` by e-mail.
 *
 * @returns The user, or null when nobody is signed in or the account is unknown.
 */
export async function getCurrentUser(): Promise<CurrentUser | null> {
     const store = actingUser.getStore();
     if (store !== undefined) return store;

     const session = await getServerSession(authOptions);
     const email = session?.user?.email;
     if (!email) return null;

     const row = await getDb().users.findFirst({
          where: { email: { equals: email.trim(), mode: 'insensitive' } },
          select: { id: true, email: true, name: true, role: true },
     });
     if (!row) return null;
     return { id: row.id, email: row.email, name: row.name, role: (row.role as UserRole | null) ?? null };
}

/**
 * @param user - The user.
 * @returns Whether the user is a workspace owner (global admin).
 */
export function isOwner(user: CurrentUser | null): boolean {
     return user?.role === 'OWNER';
}

/**
 * @param user - The user.
 * @returns Whether the account belongs to an outside tester, who may open only their test runs.
 */
export function isTester(user: CurrentUser | null): boolean {
     return user?.role === 'TESTER';
}

/**
 * @param user - The user.
 * @returns Whether the user has a management role (OWNER or PROJECT_MANAGER),
 *          the same rule the UI uses for the admin pages.
 */
export function isManager(user: CurrentUser | null): boolean {
     return user?.role === 'OWNER' || user?.role === 'PROJECT_MANAGER';
}
