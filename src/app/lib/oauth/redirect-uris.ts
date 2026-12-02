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

/** ChatGPT per-connector callback: a single path segment, nothing after it. */
const CHATGPT_CALLBACK = /^https:\/\/chatgpt\.com\/connector\/oauth\/[A-Za-z0-9_-]{1,200}$/;

/**
 * Whether a redirect URI may be registered: a known hosted callback or a
 * loopback http URL on any port (Claude Code, MCP Inspector, local agents).
 *
 * @param uri - Redirect URI from the registration request
 * @returns True when the URI is allowed
 * @example isAllowedRedirectUri('http://localhost:33418/callback') // true
 */
export function isAllowedRedirectUri(uri: string): boolean {
     if (EXACT_REDIRECTS.has(uri) || CHATGPT_CALLBACK.test(uri)) return true;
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
