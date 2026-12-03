/**
 * OAuth 2.0 Authorization Server Metadata (RFC 8414) for Nokan MCP.
 *
 * @module app/.well-known/oauth-authorization-server
 */

import { getAppUrl, OAUTH_SCOPE, TICKETS_SCOPE } from '@/app/lib/oauth/config';
import { corsPreflight, json, withCors } from '@/app/lib/oauth/http';

const METHODS = 'GET, OPTIONS';

/**
 * @returns JSON metadata document
 */
export function GET(): Response {
     const base = getAppUrl();
     return withCors(
          json({
               issuer: base,
               authorization_endpoint: `${base}/oauth/authorize`,
               token_endpoint: `${base}/api/oauth/token`,
               revocation_endpoint: `${base}/api/oauth/revoke`,
               registration_endpoint: `${base}/api/oauth/register`,
               response_types_supported: ['code'],
               code_challenge_methods_supported: ['S256'],
               grant_types_supported: ['authorization_code', 'refresh_token'],
               token_endpoint_auth_methods_supported: ['none'],
               scopes_supported: [OAUTH_SCOPE, TICKETS_SCOPE],
          }),
          METHODS
     );
}

/**
 * @returns CORS preflight response
 */
export function OPTIONS(): Response {
     return corsPreflight(METHODS);
}
