/**
 * Authentication of POST /api/crm/leads: an API key from the CRM settings
 * (x-api-key) or an OAuth access token of scope nokan:leads (Authorization:
 * Bearer), as granted by a workspace owner on the consent screen.
 *
 * @module lib/public-api/leads-auth
 */

import { LEADS_SCOPE } from '@/app/lib/oauth/config';
import type { ResolvedAccessToken } from '@/app/lib/oauth/service';
import { extractTokenFromHeader } from './token-utils';
import { isOAuthAccessToken } from './connector-auth';

/** What the check needs, injectable for tests. */
export interface LeadsAuthDeps {
     isValidApiKey: (apiKey: string | null) => Promise<boolean>;
     resolveAccessToken: (token: string) => Promise<ResolvedAccessToken | null>;
     isOwner: (userId: string) => Promise<boolean>;
}

/** Outcome of the check: how the caller authenticated, or why it may not. */
export type LeadsAuthResult = { ok: true; via: 'api_key' | 'oauth' } | { ok: false; error: string };

/**
 * Authorizes a lead intake request.
 *
 * @param headers - The x-api-key and Authorization header values
 * @param deps - Key check, token resolver and owner check
 * @returns How the caller authenticated, or the error for a 401
 */
export async function authorizeLeadIntake(headers: { apiKey: string | null; authorization: string | null }, deps: LeadsAuthDeps): Promise<LeadsAuthResult> {
     const token = extractTokenFromHeader(headers.authorization);
     if (token && isOAuthAccessToken(token)) {
          const resolved = await deps.resolveAccessToken(token);
          if (!resolved) return { ok: false, error: 'Invalid or expired access token' };
          if (resolved.scope !== LEADS_SCOPE) return { ok: false, error: 'Token is not authorized for lead intake (scope nokan:leads required)' };
          if (!(await deps.isOwner(resolved.userId))) return { ok: false, error: 'The user who connected this app is no longer a workspace owner' };
          return { ok: true, via: 'oauth' };
     }
     if (await deps.isValidApiKey(headers.apiKey)) return { ok: true, via: 'api_key' };
     return { ok: false, error: 'Invalid or missing API key' };
}
