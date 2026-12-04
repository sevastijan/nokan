/**
 * Allowlist of OAuth redirect URIs accepted at dynamic client registration.
 *
 * @module lib/oauth/redirect-uris
 */

/** Callbacks of hosted MCP clients, matched exactly. */
const EXACT_REDIRECTS = new Set([
     'https://claude.ai/api/mcp/auth_callback',
     'https://claude.com/api/mcp/auth_callback',
     'https://chatgpt.com/connector_platform_oauth_redirect',
]);

/**
 * Callbacks of our own apps that connect to Nokan, matched exactly. Built in so
 * a first-party connector works without server configuration.
 */
const FIRST_PARTY_APP_REDIRECTS = new Set(['https://crm.frostbase.pl/api/integrations/nokan/callback']);

/** ChatGPT per-connector callback: a single path segment, nothing after it. */
const CHATGPT_CALLBACK = /^https:\/\/chatgpt\.com\/connector\/oauth\/[A-Za-z0-9_-]{1,200}$/;

/**
 * Callbacks of our own apps that connect to Nokan (e.g. FrostBase), from
 * `OAUTH_APP_REDIRECT_URIS`: comma-separated, exact, https only.
 *
 * @param env - Environment, injectable for tests
 * @returns Allowed app callbacks
 * @example OAUTH_APP_REDIRECT_URIS=https://api.frostbase.pl/api/integrations/nokan/callback
 */
export function appRedirectUris(env: Record<string, string | undefined> = process.env): Set<string> {
     return new Set(
          (env.OAUTH_APP_REDIRECT_URIS ?? '')
               .split(',')
               .map((u) => u.trim())
               .filter((u) => u.startsWith('https://'))
     );
}

/**
 * Whether a redirect URI may be registered: a known hosted callback, a
 * first-party app callback (FrostBase), an app callback from `OAUTH_APP_REDIRECT_URIS`, or a loopback http URL on any port
 * (Claude Code, MCP Inspector, local agents).
 *
 * @param uri - Redirect URI from the registration request
 * @param env - Environment, injectable for tests
 * @returns True when the URI is allowed
 * @example isAllowedRedirectUri('http://localhost:33418/callback') // true
 */
export function isAllowedRedirectUri(uri: string, env: Record<string, string | undefined> = process.env): boolean {
     if (EXACT_REDIRECTS.has(uri) || FIRST_PARTY_APP_REDIRECTS.has(uri) || CHATGPT_CALLBACK.test(uri) || appRedirectUris(env).has(uri)) return true;
     let url: URL;
     try {
          url = new URL(uri);
     } catch {
          return false;
     }
     return (
          url.protocol === 'http:' &&
          (url.hostname === 'localhost' || url.hostname === '127.0.0.1') &&
          !url.username &&
          !url.password
     );
}
