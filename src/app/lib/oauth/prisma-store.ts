/**
 * PostgreSQL implementation of `OAuthStore` (server-side only).
 *
 * @module lib/oauth/prisma-store
 */

import { getDb, type Db } from '@/server/db/client';
import { OAuthService } from './service';
import type { AuthorizationCodeRecord, OAuthClientRecord, OAuthStore, TokenRecord } from './store';

/** Columns of `oauth_tokens` mapped to a TokenRecord. */
const TOKEN_SELECT = {
     id: true,
     access_hash: true,
     refresh_hash: true,
     client_id: true,
     user_id: true,
     scope: true,
     board_id: true,
     access_expires_at: true,
     refresh_expires_at: true,
     revoked_at: true,
} as const;

/** Row shape selected with TOKEN_SELECT. */
interface TokenRow {
     id: string;
     access_hash: string;
     refresh_hash: string;
     client_id: string;
     user_id: string;
     scope: string;
     board_id: string | null;
     access_expires_at: Date;
     refresh_expires_at: Date;
     revoked_at: Date | null;
}

/**
 * Maps an `oauth_tokens` row to a TokenRecord.
 *
 * @param row - Database row
 * @returns Domain record
 */
function toTokenRecord(row: TokenRow): TokenRecord {
     return {
          id: row.id,
          accessHash: row.access_hash,
          refreshHash: row.refresh_hash,
          clientId: row.client_id,
          userId: row.user_id,
          scope: row.scope,
          boardId: row.board_id ?? null,
          accessExpiresAt: row.access_expires_at,
          refreshExpiresAt: row.refresh_expires_at,
          revokedAt: row.revoked_at,
     };
}

/**
 * OAuth storage backed by the `oauth_*` tables.
 */
export class PrismaOAuthStore implements OAuthStore {
     /**
      * @param db - Prisma client (resolved lazily so importing this module needs no DATABASE_URL)
      */
     constructor(private readonly db: () => Db = getDb) {}

     /** @inheritdoc */
     async findClient(clientId: string): Promise<OAuthClientRecord | null> {
          const row = await this.db().oauth_clients.findUnique({ where: { client_id: clientId }, select: { client_id: true, name: true, redirect_uris: true } });
          return row ? { clientId: row.client_id, name: row.name, redirectUris: row.redirect_uris ?? [] } : null;
     }

     /** @inheritdoc */
     async createClient(client: OAuthClientRecord): Promise<void> {
          await this.db().oauth_clients.create({ data: { client_id: client.clientId, name: client.name, redirect_uris: client.redirectUris } });
     }

     /** @inheritdoc */
     async createCode(code: Omit<AuthorizationCodeRecord, 'usedAt'>): Promise<void> {
          await this.db().oauth_authorization_codes.create({
               data: {
                    code_hash: code.codeHash,
                    client_id: code.clientId,
                    user_id: code.userId,
                    redirect_uri: code.redirectUri,
                    code_challenge: code.codeChallenge,
                    scope: code.scope,
                    board_id: code.boardId,
                    expires_at: code.expiresAt,
               },
          });
     }

     /** @inheritdoc */
     async findCode(codeHash: string): Promise<AuthorizationCodeRecord | null> {
          const row = await this.db().oauth_authorization_codes.findUnique({ where: { code_hash: codeHash } });
          if (!row) return null;
          return {
               codeHash: row.code_hash,
               clientId: row.client_id,
               userId: row.user_id,
               redirectUri: row.redirect_uri,
               codeChallenge: row.code_challenge,
               scope: row.scope,
               boardId: row.board_id ?? null,
               expiresAt: row.expires_at,
               usedAt: row.used_at,
          };
     }

     /** @inheritdoc */
     async claimCode(codeHash: string, now: Date): Promise<boolean> {
          // Single conditional UPDATE: concurrent exchanges of one code cannot both win
          const { count } = await this.db().oauth_authorization_codes.updateMany({
               where: { code_hash: codeHash, used_at: null, expires_at: { gt: now } },
               data: { used_at: now },
          });
          return count === 1;
     }

     /** @inheritdoc */
     async createToken(token: Omit<TokenRecord, 'id' | 'revokedAt'>): Promise<void> {
          await this.db().oauth_tokens.create({
               data: {
                    access_hash: token.accessHash,
                    refresh_hash: token.refreshHash,
                    client_id: token.clientId,
                    user_id: token.userId,
                    scope: token.scope,
                    board_id: token.boardId,
                    access_expires_at: token.accessExpiresAt,
                    refresh_expires_at: token.refreshExpiresAt,
               },
          });
     }

     /** @inheritdoc */
     async findTokenByAccess(accessHash: string): Promise<TokenRecord | null> {
          const row = await this.db().oauth_tokens.findUnique({ where: { access_hash: accessHash }, select: TOKEN_SELECT });
          return row ? toTokenRecord(row) : null;
     }

     /** @inheritdoc */
     async findTokenByRefresh(refreshHash: string): Promise<TokenRecord | null> {
          const row = await this.db().oauth_tokens.findUnique({ where: { refresh_hash: refreshHash }, select: TOKEN_SELECT });
          return row ? toTokenRecord(row) : null;
     }

     /** @inheritdoc */
     async revokeByRefresh(refreshHash: string, now: Date): Promise<boolean> {
          const { count } = await this.db().oauth_tokens.updateMany({ where: { refresh_hash: refreshHash, revoked_at: null }, data: { revoked_at: now } });
          return count === 1;
     }

     /** @inheritdoc */
     async revokeById(tokenId: string, now: Date): Promise<void> {
          await this.db().oauth_tokens.updateMany({ where: { id: tokenId, revoked_at: null }, data: { revoked_at: now } });
     }

     /** @inheritdoc */
     async touchToken(tokenId: string, now: Date): Promise<void> {
          await this.db()
               .oauth_tokens.updateMany({ where: { id: tokenId }, data: { last_used_at: now } })
               .catch(() => undefined);
     }
}

let service: OAuthService | null = null;

/**
 * Shared OAuth service backed by PostgreSQL.
 *
 * @returns OAuthService singleton
 */
export function getOAuthService(): OAuthService {
     if (!service) service = new OAuthService(new PrismaOAuthStore());
     return service;
}
