/**
 * User accounts: password registration and sign-in, and resolving OAuth
 * (Google, GitHub) sign-ins to a row in `users`.
 *
 * @module server/services/accounts
 */

import bcrypt from 'bcryptjs';
import type { Db } from '@/server/db/client';
import { RpcError, badRequest } from '@/server/rpc/errors';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** bcrypt cost factor for new password hashes. */
const BCRYPT_ROUNDS = 12;

/** Signed-in identity handed to NextAuth. */
export interface AccountIdentity {
     id: string;
     email: string;
     name: string | null;
     image: string | null;
}

/**
 * Error of registration with a machine-readable code the form maps to a message.
 */
export class RegistrationError extends RpcError {
     constructor(
          status: number,
          message: string,
          readonly code: 'validation' | 'invalid_email' | 'duplicate_email' | 'oauth_account',
     ) {
          super(status, message);
     }
}

/**
 * Creates a password account.
 *
 * @param db - Prisma client
 * @param input - name, email, password, confirmPassword
 * @returns The new user id
 * @throws RegistrationError for invalid input or a taken address
 */
export async function registerAccount(db: Db, input: { name?: unknown; email?: unknown; password?: unknown; confirmPassword?: unknown }): Promise<{ id: string }> {
     const { name: rawName, email: rawEmail, password, confirmPassword } = input;
     if (!rawName || !rawEmail || !password || !confirmPassword) throw new RegistrationError(400, 'All fields are required', 'validation');
     // Emails are stored lowercase so the same address can never register twice
     const name = String(rawName).trim();
     const email = String(rawEmail).trim().toLowerCase();
     if (!EMAIL_PATTERN.test(email)) throw new RegistrationError(400, 'Invalid email address', 'invalid_email');
     if (typeof password !== 'string' || password.length < 8) throw new RegistrationError(400, 'Password must be at least 8 characters', 'validation');
     if (password.length > 200) throw new RegistrationError(400, 'Password is too long', 'validation');
     if (password !== confirmPassword) throw new RegistrationError(400, 'Passwords do not match', 'validation');

     const existing = await db.users.findUnique({ where: { email }, select: { google_id: true, github_id: true, user_credentials: { select: { user_id: true } } } });
     if (existing) {
          // An OAuth-only account exists for this address - tell the user which door to use
          if (!existing.user_credentials && (existing.google_id || existing.github_id)) throw new RegistrationError(409, 'Account uses social sign-in', 'oauth_account');
          throw new RegistrationError(409, 'Email already exists', 'duplicate_email');
     }

     const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
     try {
          return await db.users.create({
               data: { name, email, image: '', user_credentials: { create: { password_hash: passwordHash } } },
               select: { id: true },
          });
     } catch (err) {
          if ((err as { code?: string }).code === 'P2002') throw new RegistrationError(409, 'Email already exists', 'duplicate_email');
          throw err;
     }
}

/**
 * Checks e-mail and password.
 *
 * @param db - Prisma client
 * @param email - E-mail as typed
 * @param password - Password as typed
 * @returns The identity, or null for wrong credentials
 */
export async function verifyPassword(db: Db, email: string, password: string): Promise<AccountIdentity | null> {
     if (!email || !password || password.length > 200) return null;
     const user = await db.users.findUnique({
          where: { email: email.trim().toLowerCase() },
          select: { id: true, email: true, name: true, image: true, user_credentials: { select: { password_hash: true } } },
     });
     const hash = user?.user_credentials?.password_hash;
     if (!user || !hash || !(await bcrypt.compare(password, hash))) return null;
     return { id: user.id, email: user.email, name: user.name, image: user.image };
}

/**
 * Resolves an OAuth sign-in to a user row: by provider id, else by e-mail
 * (linking the provider to the existing account), else a new user.
 *
 * @param db - Prisma client
 * @param provider - "google" or "github"
 * @param profile - Provider account id, e-mail, name and image
 * @returns Database user id
 */
export async function resolveOAuthUser(
     db: Db,
     provider: 'google' | 'github',
     profile: { providerAccountId: string; email?: string | null; name?: string | null; image?: string | null },
): Promise<string> {
     const idColumn = provider === 'google' ? 'google_id' : 'github_id';
     const byProvider = await db.users.findFirst({ where: { [idColumn]: profile.providerAccountId }, select: { id: true } });
     if (byProvider) return byProvider.id;

     const email = (profile.email ?? '').trim().toLowerCase();
     if (!email) throw badRequest('The provider did not share an e-mail address');

     // The address may already belong to a password account or one created by an invitation:
     // link the provider instead of inserting a duplicate
     const byEmail = await db.users.findUnique({ where: { email }, select: { id: true } });
     if (byEmail) {
          await db.users.update({ where: { id: byEmail.id }, data: { [idColumn]: profile.providerAccountId } });
          return byEmail.id;
     }

     const created = await db.users.create({
          data: { [idColumn]: profile.providerAccountId, email, name: profile.name ?? '', image: profile.image ?? '' },
          select: { id: true },
     });
     return created.id;
}
