/**
 * Path-suffixed alias of the protected resource metadata (RFC 9728 section 3.1):
 * clients deriving the URL from the resource path `/api/mcp` fetch
 * `/.well-known/oauth-protected-resource/api/mcp`.
 *
 * @module app/.well-known/oauth-protected-resource/api/mcp
 */

export { GET, OPTIONS } from '../../route';
