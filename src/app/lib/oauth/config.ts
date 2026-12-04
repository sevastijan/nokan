/**
 * OAuth / MCP configuration shared by routes and services.
 *
 * @module lib/oauth/config
 */

/** Scope of MCP clients: the user's boards through the MCP server. */
export const OAUTH_SCOPE = 'nokan:mcp';

/**
 * Scope of app connectors (e.g. FrostBase support): tickets on ONE board the
 * user picks on the consent screen, through the public tickets API only.
 */
export const TICKETS_SCOPE = 'nokan:tickets';

/**
 * Scope of website connectors (e.g. the FrostBase site): create leads in the
 * CRM through POST /api/crm/leads only. Only a workspace OWNER may grant it.
 */
export const LEADS_SCOPE = 'nokan:leads';

/** Scopes this server grants. */
export type OAuthScope = typeof OAUTH_SCOPE | typeof TICKETS_SCOPE | typeof LEADS_SCOPE;

/**
 * Parses the `scope` parameter of an authorize request. A missing scope means
 * MCP, so existing MCP clients keep working unchanged.
 *
 * @param raw - Raw `scope` value
 * @returns Granted scope, or null when unsupported
 * @example parseScope(undefined) // 'nokan:mcp'
 */
export function parseScope(raw: string | undefined): OAuthScope | null {
     const value = raw?.trim();
     if (!value || value === OAUTH_SCOPE) return OAUTH_SCOPE;
     if (value === TICKETS_SCOPE) return TICKETS_SCOPE;
     if (value === LEADS_SCOPE) return LEADS_SCOPE;
     return null;
}

/** Lifetime of an access token (seconds). */
export const ACCESS_TTL_SECONDS = 60 * 60;

/** Lifetime of a refresh token (milliseconds). */
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Lifetime of an authorization code (milliseconds). */
export const CODE_TTL_MS = 10 * 60 * 1000;

/**
 * Public base URL of the app, without a trailing slash. Used as the OAuth
 * issuer and to build endpoint URLs in metadata documents.
 *
 * @returns Base URL, e.g. https://nokan.nkdlab.space
 */
export function getAppUrl(): string {
     const url = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || 'https://nokan.nkdlab.space';
     return url.replace(/\/+$/, '');
}
