/**
 * OAuth 2.0 Protected Resource Metadata (RFC 9728) for the Nokan MCP endpoint.
 *
 * @module app/.well-known/oauth-protected-resource
 */

import { getAppUrl, OAUTH_SCOPE } from '@/app/lib/oauth/config';
import { corsPreflight, json, withCors } from '@/app/lib/oauth/http';

const METHODS = 'GET, OPTIONS';

/**
 * @returns JSON metadata document
 */
export function GET(): Response {
     const base = getAppUrl();
     return withCors(
          json({
               resource: `${base}/api/mcp`,
               authorization_servers: [base],
               scopes_supported: [OAUTH_SCOPE],
               bearer_methods_supported: ['header'],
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
