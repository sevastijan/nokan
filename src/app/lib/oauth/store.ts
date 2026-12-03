/**
 * Persistence contract of the OAuth server. Services depend on this interface,
 * so they can be tested with an in-memory store; production uses the Supabase
 * implementation in `supabase-store.ts`.
 *
 * @module lib/oauth/store
 */

/** A registered (public) OAuth client. */
export interface OAuthClientRecord {
     clientId: string;
     name: string;
     redirectUris: string[];
}

/** A stored authorization code (hash only). */
export interface AuthorizationCodeRecord {
     codeHash: string;
     clientId: string;
     userId: string;
     redirectUri: string;
     codeChallenge: string;
     scope: string;
     /** Board the grant is limited to (scope nokan:tickets); null for MCP. */
     boardId: string | null;
     expiresAt: Date;
     usedAt: Date | null;
}

/** A stored token pair (hashes only). */
export interface TokenRecord {
     id: string;
     accessHash: string;
     refreshHash: string;
     clientId: string;
     userId: string;
     scope: string;
     /** Board the grant is limited to (scope nokan:tickets); null for MCP. */
     boardId: string | null;
     accessExpiresAt: Date;
     refreshExpiresAt: Date;
     revokedAt: Date | null;
}

/** Storage operations needed by the OAuth services. */
export interface OAuthStore {
     /**
      * @param clientId - Public client id
      * @returns The client or null
      */
     findClient(clientId: string): Promise<OAuthClientRecord | null>;

     /**
      * @param client - Client to insert
      */
     createClient(client: OAuthClientRecord): Promise<void>;

     /**
      * @param code - Code to insert
      */
     createCode(code: Omit<AuthorizationCodeRecord, 'usedAt'>): Promise<void>;

     /**
      * @param codeHash - SHA-256 of the raw code
      * @returns The code or null
      */
     findCode(codeHash: string): Promise<AuthorizationCodeRecord | null>;

     /**
      * Atomically marks an unused, unexpired code as used.
      *
      * @param codeHash - SHA-256 of the raw code
      * @param now - Current time
      * @returns True when this call claimed the code
      */
     claimCode(codeHash: string, now: Date): Promise<boolean>;

     /**
      * @param token - Token pair to insert
      */
     createToken(token: Omit<TokenRecord, 'id' | 'revokedAt'>): Promise<void>;

     /**
      * @param accessHash - SHA-256 of the raw access token
      * @returns The token or null
      */
     findTokenByAccess(accessHash: string): Promise<TokenRecord | null>;

     /**
      * @param refreshHash - SHA-256 of the raw refresh token
      * @returns The token or null
      */
     findTokenByRefresh(refreshHash: string): Promise<TokenRecord | null>;

     /**
      * Atomically revokes a not yet revoked token pair by its refresh hash.
      *
      * @param refreshHash - SHA-256 of the raw refresh token
      * @param now - Current time
      * @returns True when this call revoked it
      */
     revokeByRefresh(refreshHash: string, now: Date): Promise<boolean>;

     /**
      * Revokes a token pair by row id (idempotent).
      *
      * @param tokenId - Token row id
      * @param now - Current time
      */
     revokeById(tokenId: string, now: Date): Promise<void>;

     /**
      * Records the last use of a token (best effort).
      *
      * @param tokenId - Token row id
      * @param now - Current time
      */
     touchToken(tokenId: string, now: Date): Promise<void>;
}
