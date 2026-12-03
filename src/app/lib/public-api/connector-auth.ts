/**
 * OAuth connector tokens on the public tickets API.
 *
 * An app connected through OAuth (scope nokan:tickets, e.g. FrostBase) calls
 * `/api/public/tickets` with its access token instead of a board API token.
 * The grant is limited to the board picked on the consent screen, and it
 * stops working as soon as the user who granted it loses access to that board.
 *
 * @module lib/public-api/connector-auth
 */

import { TICKETS_SCOPE } from '@/app/lib/oauth/config';
import type { ResolvedAccessToken } from '@/app/lib/oauth/service';
import type { BoardAccessCheck } from '@/app/lib/oauth/authorize';
import type { PublicApiContext } from './types';

/** Prefix of OAuth access tokens (see `randomToken('nmcp_at')`). */
export const OAUTH_ACCESS_PREFIX = 'nmcp_at_';

/** Requests per minute allowed for one connector token. */
const CONNECTOR_RATE_LIMIT = 60;

/**
 * @param token - Raw bearer token
 * @returns True when the token is an OAuth access token rather than a board token
 */
export function isOAuthAccessToken(token: string): boolean {
     return token.startsWith(OAUTH_ACCESS_PREFIX);
}

/**
 * Builds the public API context of a resolved OAuth token. Connectors may read
 * and create tickets on their board, never delete.
 *
 * @param resolved - Resolved token, or null when unknown, revoked or expired
 * @param canAccess - Board access check for the granting user
 * @returns Context, or an error message for a 401
 */
export async function connectorContext(
     resolved: ResolvedAccessToken | null,
     canAccess: BoardAccessCheck
): Promise<{ ok: true; context: PublicApiContext } | { ok: false; error: string }> {
     if (!resolved) return { ok: false, error: 'Invalid or expired access token' };
     if (resolved.scope !== TICKETS_SCOPE || !resolved.boardId) {
          return { ok: false, error: 'Token is not authorized for the tickets API (scope nokan:tickets required)' };
     }
     if (!(await canAccess(resolved.userId, resolved.boardId))) {
          return { ok: false, error: 'The user who connected this app no longer has access to the board' };
     }
     return {
          ok: true,
          context: {
               boardId: resolved.boardId,
               tokenId: `oauth:${resolved.tokenId}`,
               permissions: { read: true, write: true, delete: false },
               rateLimitPerMinute: CONNECTOR_RATE_LIMIT,
          },
     };
}
