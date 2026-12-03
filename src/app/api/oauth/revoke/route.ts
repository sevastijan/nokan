/**
 * OAuth token revocation endpoint (RFC 7009). Used by connected apps on
 * "Rozłącz" so the grant ends in Nokan too, not only in the app.
 *
 * @module app/api/oauth/revoke
 */

import { checkRateLimit } from '@/app/lib/public-api/rate-limiter';
import { getOAuthService } from '@/app/lib/oauth/supabase-store';
import { corsPreflight, getClientIp, oauthError, withCors } from '@/app/lib/oauth/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const METHODS = 'POST, OPTIONS';

/** Revocation requests allowed per IP per minute. */
const REVOKE_LIMIT_PER_MINUTE = 30;

/**
 * @param request - Form-encoded body with `token` and `client_id`
 * @returns 200 for any valid request (RFC 7009 2.2), 400 when parameters are missing
 */
async function handle(request: Request): Promise<Response> {
     if (!checkRateLimit(`oauth:revoke:${getClientIp(request)}`, REVOKE_LIMIT_PER_MINUTE).allowed) {
          return oauthError('temporarily_unavailable', 'Too many requests', 429);
     }
     const params = new URLSearchParams(await request.text().catch(() => ''));
     const token = params.get('token');
     const clientId = params.get('client_id');
     if (!token || !clientId) return oauthError('invalid_request', 'token and client_id are required');
     try {
          await getOAuthService().revokeToken({ token, clientId });
     } catch (err) {
          console.error('[oauth] revoke failed', err);
          return oauthError('server_error', 'Revocation failed', 500);
     }
     return new Response(null, { status: 200 });
}

/**
 * @param request - Incoming request
 * @returns Revocation response with CORS headers
 */
export async function POST(request: Request): Promise<Response> {
     return withCors(await handle(request), METHODS);
}

/**
 * @returns CORS preflight response
 */
export function OPTIONS(): Response {
     return corsPreflight(METHODS);
}
