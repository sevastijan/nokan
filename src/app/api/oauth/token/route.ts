/**
 * OAuth token endpoint (RFC 6749): `authorization_code` with PKCE and
 * rotating `refresh_token` grants for public clients.
 *
 * @module app/api/oauth/token
 */

import { checkRateLimit } from '@/app/lib/public-api/rate-limiter';
import { getOAuthService } from '@/app/lib/oauth/supabase-store';
import { corsPreflight, getClientIp, json, NO_STORE, oauthError, withCors } from '@/app/lib/oauth/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const METHODS = 'POST, OPTIONS';

/** Token requests allowed per IP per minute. */
const TOKEN_LIMIT_PER_MINUTE = 30;

/**
 * Reads a form-encoded or JSON body into a flat string map.
 *
 * @param request - Incoming request
 * @returns Parameters
 */
async function readParams(request: Request): Promise<Record<string, string>> {
     const type = request.headers.get('content-type') ?? '';
     const out: Record<string, string> = {};
     if (type.includes('application/json')) {
          const body: unknown = await request.json();
          if (body && typeof body === 'object' && !Array.isArray(body)) {
               for (const [key, value] of Object.entries(body)) if (typeof value === 'string') out[key] = value;
          }
     } else {
          new URLSearchParams(await request.text()).forEach((value, key) => {
               out[key] = value;
          });
     }
     return out;
}

/**
 * @param request - Token request
 * @returns Token pair or RFC 6749 error
 */
async function handle(request: Request): Promise<Response> {
     if (!checkRateLimit(`oauth:token:${getClientIp(request)}`, TOKEN_LIMIT_PER_MINUTE).allowed) {
          return oauthError('temporarily_unavailable', 'Too many requests', 429);
     }

     let p: Record<string, string>;
     try {
          p = await readParams(request);
     } catch {
          return oauthError('invalid_request', 'Malformed request body');
     }

     const oauth = getOAuthService();
     try {
          if (p.grant_type === 'authorization_code') {
               if (!p.code || !p.client_id || !p.redirect_uri || !p.code_verifier) {
                    return oauthError('invalid_request', 'code, client_id, redirect_uri and code_verifier are required');
               }
               const pair = await oauth.exchangeCode({ code: p.code, clientId: p.client_id, redirectUri: p.redirect_uri, codeVerifier: p.code_verifier });
               return pair ? json(pair, 200, NO_STORE) : oauthError('invalid_grant', 'Invalid or expired authorization code');
          }
          if (p.grant_type === 'refresh_token') {
               if (!p.refresh_token || !p.client_id) return oauthError('invalid_request', 'refresh_token and client_id are required');
               const pair = await oauth.refreshTokens({ refreshToken: p.refresh_token, clientId: p.client_id });
               return pair ? json(pair, 200, NO_STORE) : oauthError('invalid_grant', 'Invalid or expired refresh token');
          }
     } catch (err) {
          console.error('[oauth] token request failed', err);
          return oauthError('server_error', 'Token request failed', 500);
     }
     return oauthError('unsupported_grant_type', 'Supported grant types: authorization_code, refresh_token');
}

/**
 * @param request - Incoming request
 * @returns Token response with CORS headers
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
