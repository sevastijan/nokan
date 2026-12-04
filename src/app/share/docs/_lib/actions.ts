'use server';

import { cookies } from 'next/headers';
import { getDb } from '@/server/db/client';
import { unlockCookieName, verifySharePassword } from '@/server/services/wikiShare';

/** Result shown by the password form. */
export interface UnlockState {
     error: 'wrong' | 'limited' | null;
}

/**
 * Checks the password of a shared page and remembers it in a cookie for 30 days.
 *
 * @param token - Share token
 * @param _prev - Previous form state
 * @param form - Form data with "password"
 * @returns Error state; on success the page re-renders unlocked
 */
export async function unlockShare(token: string, _prev: UnlockState, form: FormData): Promise<UnlockState> {
     const result = await verifySharePassword(getDb(), token, String(form.get('password') ?? ''));
     if (result === 'limited') return { error: 'limited' };
     if (!result) return { error: 'wrong' };
     // SameSite=None in production so a password-protected page also unlocks inside an <iframe> on another site.
     const secure = process.env.NODE_ENV === 'production';
     (await cookies()).set(unlockCookieName(token), result, { httpOnly: true, secure, sameSite: secure ? 'none' : 'lax', path: '/share/docs', maxAge: 30 * 86400 });
     return { error: null };
}
