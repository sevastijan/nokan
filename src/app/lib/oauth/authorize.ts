/**
 * Authorization endpoint decisions (RFC 6749 section 4.1, PKCE RFC 7636),
 * kept free of Next.js so they are unit-testable.
 *
 * Security invariant: the supplied `redirect_uri` is redirected to only after
 * the client exists AND the URI is registered for that client.
 *
 * @module lib/oauth/authorize
 */

import { OAUTH_SCOPE } from './config';
import type { OAuthService } from './service';

/** Raw (untrusted) query or form parameters of an authorize request. */
export interface AuthorizeParams {
     client_id?: string;
     redirect_uri?: string;
     code_challenge?: string;
     code_challenge_method?: string;
     response_type?: string;
     state?: string;
     scope?: string;
}

/** Names of the parameters read from an authorize request. */
export const AUTHORIZE_PARAM_KEYS = ['client_id', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'response_type', 'state', 'scope'] as const;

/** A validated authorize request (client and redirect URI verified). */
export interface AuthorizeRequest {
     clientId: string;
     clientName: string;
     redirectUri: string;
     codeChallenge: string;
     state?: string;
}

/** Result of validating an authorize request. */
export type ValidationResult =
     | { ok: true; request: AuthorizeRequest }
     /** Untrusted client or redirect URI: show an error page, never redirect. */
     | { ok: false; kind: 'page'; message: string }
     /** Trusted client and redirect URI: report the error by redirecting. */
     | { ok: false; kind: 'redirect'; redirectUrl: string };

/**
 * Appends OAuth response parameters to a verified redirect URI.
 *
 * @param redirectUri - Redirect URI already verified against the client
 * @param params - Parameters to append; undefined values are skipped
 * @returns Full redirect URL
 */
export function buildRedirect(redirectUri: string, params: Record<string, string | undefined>): string {
     const url = new URL(redirectUri);
     for (const [key, value] of Object.entries(params)) {
          if (value !== undefined) url.searchParams.set(key, value);
     }
     return url.toString();
}

/**
 * Validates an authorize request. The client and redirect URI are checked
 * first; every later failure is reported to the (then trusted) redirect URI.
 *
 * @param oauth - OAuth service
 * @param params - Raw query parameters
 * @returns Validated request, error page or error redirect
 */
export async function validateAuthorizeRequest(oauth: OAuthService, params: AuthorizeParams): Promise<ValidationResult> {
     const client = await oauth.findTrustedClient(params.client_id, params.redirect_uri);
     if (!client) {
          return { ok: false, kind: 'page', message: 'Nieprawidłowe żądanie autoryzacji: nieznana aplikacja lub niezarejestrowany adres powrotu.' };
     }
     const redirectUri = params.redirect_uri as string;
     const fail = (error: string, description: string): ValidationResult => ({
          ok: false,
          kind: 'redirect',
          redirectUrl: buildRedirect(redirectUri, { error, error_description: description, state: params.state }),
     });

     if (params.response_type !== 'code') return fail('unsupported_response_type', 'response_type must be code');
     if (!params.code_challenge || params.code_challenge_method !== 'S256') {
          return fail('invalid_request', 'PKCE with code_challenge_method=S256 is required');
     }
     return {
          ok: true,
          request: {
               clientId: client.clientId,
               clientName: client.name,
               redirectUri,
               codeChallenge: params.code_challenge,
               state: params.state,
          },
     };
}

/**
 * Decides the outcome of the consent screen. Re-verifies the client and
 * redirect URI because form data is untrusted.
 *
 * @param oauth - OAuth service
 * @param request - Request fields posted by the consent form
 * @param userId - Signed-in user id, or null
 * @param approve - True for "Zezwól", false for "Odmów"
 * @returns URL to redirect the browser to (with a code or error=access_denied)
 * @throws Error when the client or redirect URI is invalid (the caller must not redirect)
 */
export async function decideAuthorization(
     oauth: OAuthService,
     request: Omit<AuthorizeRequest, 'clientName'>,
     userId: string | null,
     approve: boolean
): Promise<string> {
     const client = await oauth.findTrustedClient(request.clientId, request.redirectUri);
     if (!client) throw new Error('invalid client or redirect_uri');
     if (!approve || !userId || !request.codeChallenge) {
          return buildRedirect(request.redirectUri, { error: 'access_denied', state: request.state });
     }
     const code = await oauth.issueCode({
          clientId: request.clientId,
          userId,
          redirectUri: request.redirectUri,
          codeChallenge: request.codeChallenge,
          scope: OAUTH_SCOPE,
     });
     return buildRedirect(request.redirectUri, { code, state: request.state });
}
