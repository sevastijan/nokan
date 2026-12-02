/**
 * HTTP helpers for the public OAuth and MCP endpoints: CORS and OAuth error
 * responses. These endpoints use bearer tokens and public clients only (no
 * cookies), so any origin is allowed.
 *
 * @module lib/oauth/http
 */

/** Headers browsers may send to the OAuth / MCP endpoints. */
const ALLOW_HEADERS = 'Content-Type, Authorization, MCP-Protocol-Version';

/** Cache headers required on token responses (RFC 6749 section 5.1). */
export const NO_STORE = { 'Cache-Control': 'no-store', Pragma: 'no-cache' } as const;

/**
 * CORS headers for an endpoint.
 *
 * @param methods - Allowed methods, e.g. "GET, OPTIONS"
 * @param expose - Response headers the browser may read
 * @returns Header map
 */
export function corsHeaders(methods: string, expose?: string): Record<string, string> {
     return {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Headers': ALLOW_HEADERS,
          'Access-Control-Allow-Methods': methods,
          ...(expose ? { 'Access-Control-Expose-Headers': expose } : {}),
     };
}

/**
 * Returns the response with CORS headers added (copied first when its headers are immutable).
 *
 * @param res - Response to decorate
 * @param methods - Allowed methods
 * @param expose - Response headers the browser may read
 * @returns Response with CORS headers
 */
export function withCors(res: Response, methods: string, expose?: string): Response {
     const headers = corsHeaders(methods, expose);
     try {
          for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
          return res;
     } catch {
          const copy = new Response(res.body, { status: res.status, statusText: res.statusText, headers: res.headers });
          for (const [k, v] of Object.entries(headers)) copy.headers.set(k, v);
          return copy;
     }
}

/**
 * 204 answer to a CORS preflight.
 *
 * @param methods - Allowed methods
 * @param expose - Response headers the browser may read
 * @returns Preflight response
 */
export function corsPreflight(methods: string, expose?: string): Response {
     return new Response(null, { status: 204, headers: { ...corsHeaders(methods, expose), 'Access-Control-Max-Age': '86400' } });
}

/**
 * JSON response helper.
 *
 * @param body - JSON body
 * @param status - HTTP status
 * @param headers - Extra headers
 * @returns Response
 */
export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
     return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

/**
 * OAuth error response (RFC 6749 section 5.2).
 *
 * @param error - Error code
 * @param description - Human-readable description
 * @param status - HTTP status
 * @returns Response
 */
export function oauthError(error: string, description: string, status = 400): Response {
     return json({ error, error_description: description }, status, NO_STORE);
}

/**
 * Client IP for rate limiting (first X-Forwarded-For entry behind the proxy).
 *
 * @param request - Incoming request
 * @returns IP address or "unknown"
 */
export function getClientIp(request: Request): string {
     const forwarded = request.headers.get('x-forwarded-for');
     if (forwarded) return forwarded.split(',')[0].trim();
     return request.headers.get('x-real-ip') ?? 'unknown';
}
