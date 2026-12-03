/**
 * POST /api/auth/register: creates a password account.
 *
 * @module app/api/auth/register
 */

import { NextResponse } from 'next/server';
import { getDb } from '@/server/db/client';
import { registerAccount, RegistrationError } from '@/server/services/accounts';
import { checkRateLimit } from '@/app/lib/public-api/rate-limiter';

export const dynamic = 'force-dynamic';

/**
 * @param request - JSON { name, email, password, confirmPassword }
 * @returns { success: true } or { error, code }
 */
export async function POST(request: Request) {
     const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
     if (!checkRateLimit(`register:${ip}`, 10).allowed) {
          return NextResponse.json({ error: 'Too many attempts, try again in a minute', code: 'validation' }, { status: 429 });
     }
     try {
          const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
          await registerAccount(getDb(), body);
          return NextResponse.json({ success: true });
     } catch (error) {
          if (error instanceof RegistrationError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
          console.error('Registration error:', error);
          return NextResponse.json({ error: 'Internal server error', code: 'server' }, { status: 500 });
     }
}
