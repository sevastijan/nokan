/**
 * Dynamic client registration (RFC 7591) for MCP clients. Public clients only;
 * redirect URIs must pass the allowlist.
 *
 * @module app/api/oauth/register
 */

import { checkRateLimit } from '@/app/lib/public-api/rate-limiter';
import { ClientRegistrationError } from '@/app/lib/oauth/service';
import { getOAuthService } from '@/app/lib/oauth/supabase-store';
import { corsPreflight, getClientIp, json, NO_STORE, oauthError, withCors } from '@/app/lib/oauth/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const METHODS = 'POST, OPTIONS';

/** Registrations allowed per IP per minute. */
const REGISTER_LIMIT_PER_MINUTE = 10;

/**
 * @param request - JSON body `{ client_name?: string, redirect_uris: string[] }`
 * @returns 201 with the registered client, or an RFC 7591 error
 */
async function handle(request: Request): Promise<Response> {
     if (!checkRateLimit(`oauth:register:${getClientIp(request)}`, REGISTER_LIMIT_PER_MINUTE).allowed) {
          return oauthError('temporarily_unavailable', 'Too many requests', 429);
     }

     let body: unknown;
     try {
          body = await request.json();
     } catch {
          return oauthError('invalid_client_metadata', 'Body must be valid JSON');
     }
     if (!body || typeof body !== 'object' || Array.isArray(body)) {
          return oauthError('invalid_client_metadata', 'Body must be a JSON object');
     }
     const { client_name: clientName, redirect_uris: redirectUris } = body as { client_name?: unknown; redirect_uris?: unknown };
     if (clientName !== undefined && typeof clientName !== 'string') {
          return oauthError('invalid_client_metadata', 'client_name must be a string');
     }
     if (!Array.isArray(redirectUris) || !redirectUris.every((u) => typeof u === 'string')) {
          return oauthError('invalid_client_metadata', 'redirect_uris must be an array of strings');
     }

     try {
          const client = await getOAuthService().registerClient({ clientName, redirectUris });
          return json(
               { ...client, token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] },
               201,
               NO_STORE
          );
     } catch (err) {
          if (err instanceof ClientRegistrationError) return oauthError(err.code, err.message);
          console.error('[oauth] register failed', err);
          return oauthError('server_error', 'Registration failed', 500);
     }
}

/**
 * @param request - Incoming request
 * @returns Registration response with CORS headers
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
