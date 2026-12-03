/**
 * OAuth 2.1 server logic for MCP clients: dynamic client registration,
 * authorization codes with PKCE, rotating refresh tokens and access token
 * resolution. Framework-free; storage is injected (see `OAuthStore`).
 *
 * @module lib/oauth/service
 */

import { randomUUID } from 'crypto';
import { ACCESS_TTL_SECONDS, CODE_TTL_MS, REFRESH_TTL_MS } from './config';
import { hashSecret, randomToken, verifyPkce } from './crypto';
import { isAllowedRedirectUri } from './redirect-uris';
import type { OAuthStore } from './store';

/** Token pair returned by the token endpoint. */
export interface TokenPair {
     access_token: string;
     refresh_token: string;
     expires_in: number;
     token_type: 'Bearer';
     scope: string;
     /** Board the grant is limited to; present for scope nokan:tickets. */
     board_id?: string;
}

/** Owner and limits of a valid access token. */
export interface ResolvedAccessToken {
     userId: string;
     clientId: string;
     tokenId: string;
     scope: string;
     boardId: string | null;
}

/** Thrown by `registerClient` for invalid client metadata. */
export class ClientRegistrationError extends Error {
     /**
      * @param code - RFC 7591 error code
      * @param message - Human-readable description
      */
     constructor(
          public readonly code: 'invalid_redirect_uri' | 'invalid_client_metadata',
          message: string
     ) {
          super(message);
          this.name = 'ClientRegistrationError';
     }
}

/**
 * OAuth operations bound to a store and a clock.
 */
export class OAuthService {
     /**
      * @param store - Persistence implementation
      * @param now - Clock, injectable for tests
      */
     constructor(
          private readonly store: OAuthStore,
          private readonly now: () => Date = () => new Date()
     ) {}

     /**
      * Dynamic client registration (RFC 7591) for public clients.
      *
      * @param input - Client name and redirect URIs
      * @returns Registered client
      * @throws ClientRegistrationError for empty or disallowed redirect URIs
      */
     async registerClient(input: { clientName?: string; redirectUris: string[] }): Promise<{
          client_id: string;
          client_name: string;
          redirect_uris: string[];
     }> {
          const uris = input.redirectUris;
          if (!Array.isArray(uris) || uris.length === 0 || uris.length > 10) {
               throw new ClientRegistrationError('invalid_client_metadata', 'redirect_uris must have 1-10 entries');
          }
          if (!uris.every((u) => typeof u === 'string' && isAllowedRedirectUri(u))) {
               throw new ClientRegistrationError('invalid_redirect_uri', 'redirect_uri is not allowed');
          }
          const name = (input.clientName?.trim() || 'MCP client').slice(0, 100);
          const clientId = `nmcp_client_${randomUUID()}`;
          await this.store.createClient({ clientId, name, redirectUris: uris });
          return { client_id: clientId, client_name: name, redirect_uris: uris };
     }

     /**
      * Returns the client when `redirectUri` is registered for it.
      *
      * @param clientId - Public client id
      * @param redirectUri - Redirect URI to check
      * @returns Client or null
      */
     async findTrustedClient(clientId: string | undefined, redirectUri: string | undefined) {
          if (!clientId || !redirectUri) return null;
          const client = await this.store.findClient(clientId);
          if (!client || !client.redirectUris.includes(redirectUri)) return null;
          return client;
     }

     /**
      * Issues a single-use authorization code valid for 10 minutes.
      *
      * @param input - Client, user, redirect URI, PKCE challenge and scope
      * @returns Raw authorization code
      * @throws Error when the client is unknown or the redirect URI is not registered
      */
     async issueCode(input: {
          clientId: string;
          userId: string;
          redirectUri: string;
          codeChallenge: string;
          scope: string;
          boardId?: string | null;
     }): Promise<string> {
          const client = await this.findTrustedClient(input.clientId, input.redirectUri);
          if (!client) throw new Error('unknown client or unregistered redirect_uri');
          const code = randomToken('nmcp_code');
          await this.store.createCode({
               codeHash: hashSecret(code),
               clientId: input.clientId,
               userId: input.userId,
               redirectUri: input.redirectUri,
               codeChallenge: input.codeChallenge,
               scope: input.scope,
               boardId: input.boardId ?? null,
               expiresAt: new Date(this.now().getTime() + CODE_TTL_MS),
          });
          return code;
     }

     /**
      * Exchanges an authorization code for a token pair. Enforces single use,
      * expiry, client, redirect URI and PKCE.
      *
      * @param input - Raw code, client id, redirect URI and PKCE verifier
      * @returns Token pair, or null on any failure
      */
     async exchangeCode(input: {
          code: string;
          clientId: string;
          redirectUri: string;
          codeVerifier: string;
     }): Promise<TokenPair | null> {
          const codeHash = hashSecret(input.code);
          const row = await this.store.findCode(codeHash);
          const now = this.now();
          if (!row || row.usedAt || row.expiresAt.getTime() <= now.getTime()) return null;
          if (row.clientId !== input.clientId || row.redirectUri !== input.redirectUri) return null;
          if (!(await this.store.findClient(input.clientId))) return null;
          if (!verifyPkce(input.codeVerifier, row.codeChallenge)) return null;
          if (!(await this.store.claimCode(codeHash, now))) return null;
          return this.createTokenPair(row.clientId, row.userId, row.scope, row.boardId);
     }

     /**
      * Rotating refresh: the old pair is revoked atomically (a replayed refresh
      * token gets null) and a new pair is issued.
      *
      * @param input - Raw refresh token and client id
      * @returns New token pair, or null on any failure
      */
     async refreshTokens(input: { refreshToken: string; clientId: string }): Promise<TokenPair | null> {
          const refreshHash = hashSecret(input.refreshToken);
          const row = await this.store.findTokenByRefresh(refreshHash);
          const now = this.now();
          if (!row || row.revokedAt || row.refreshExpiresAt.getTime() <= now.getTime()) return null;
          if (row.clientId !== input.clientId) return null;
          if (!(await this.store.findClient(input.clientId))) return null;
          if (!(await this.store.revokeByRefresh(refreshHash, now))) return null;
          return this.createTokenPair(row.clientId, row.userId, row.scope, row.boardId);
     }

     /**
      * Token revocation (RFC 7009): revokes the pair that the access or refresh
      * token belongs to. Unknown tokens and other clients' tokens are ignored,
      * as the RFC requires the same response either way.
      *
      * @param input - Raw access or refresh token and client id
      */
     async revokeToken(input: { token: string; clientId: string }): Promise<void> {
          const hash = hashSecret(input.token);
          const row = (await this.store.findTokenByRefresh(hash)) ?? (await this.store.findTokenByAccess(hash));
          if (!row || row.clientId !== input.clientId || row.revokedAt) return;
          await this.store.revokeById(row.id, this.now());
     }

     /**
      * Resolves a raw access token to its owner.
      *
      * @param raw - Bearer token from the request
      * @returns Owner, client, scope and board of a valid token, or null when unknown, revoked or expired
      */
     async resolveAccessToken(raw: string): Promise<ResolvedAccessToken | null> {
          const row = await this.store.findTokenByAccess(hashSecret(raw));
          const now = this.now();
          if (!row || row.revokedAt || row.accessExpiresAt.getTime() <= now.getTime()) return null;
          void this.store.touchToken(row.id, now).catch(() => undefined);
          return { userId: row.userId, clientId: row.clientId, tokenId: row.id, scope: row.scope, boardId: row.boardId };
     }

     /**
      * Mints and stores a new token pair.
      *
      * @param clientId - Client the pair belongs to
      * @param userId - User the pair acts for
      * @param scope - Granted scope
      * @param boardId - Board the grant is limited to, or null
      * @returns Raw token pair
      */
     private async createTokenPair(clientId: string, userId: string, scope: string, boardId: string | null): Promise<TokenPair> {
          const access = randomToken('nmcp_at');
          const refresh = randomToken('nmcp_rt');
          const now = this.now().getTime();
          await this.store.createToken({
               accessHash: hashSecret(access),
               refreshHash: hashSecret(refresh),
               clientId,
               userId,
               scope,
               boardId,
               accessExpiresAt: new Date(now + ACCESS_TTL_SECONDS * 1000),
               refreshExpiresAt: new Date(now + REFRESH_TTL_MS),
          });
          const pair: TokenPair = { access_token: access, refresh_token: refresh, expires_in: ACCESS_TTL_SECONDS, token_type: 'Bearer', scope };
          if (boardId) pair.board_id = boardId;
          return pair;
     }
}
