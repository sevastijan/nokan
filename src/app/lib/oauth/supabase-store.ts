/**
 * Supabase implementation of `OAuthStore` (service role, server-side only).
 *
 * @module lib/oauth/supabase-store
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseAdmin } from '@/app/lib/supabase';
import { OAuthService } from './service';
import type { AuthorizationCodeRecord, OAuthClientRecord, OAuthStore, TokenRecord } from './store';

/** Row shape of `oauth_tokens`. */
interface TokenRow {
     id: string;
     access_hash: string;
     refresh_hash: string;
     client_id: string;
     user_id: string;
     scope: string;
     board_id: string | null;
     access_expires_at: string;
     refresh_expires_at: string;
     revoked_at: string | null;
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
          accessExpiresAt: new Date(row.access_expires_at),
          refreshExpiresAt: new Date(row.refresh_expires_at),
          revokedAt: row.revoked_at ? new Date(row.revoked_at) : null,
     };
}

const TOKEN_COLUMNS = 'id, access_hash, refresh_hash, client_id, user_id, scope, board_id, access_expires_at, refresh_expires_at, revoked_at';

/**
 * OAuth storage backed by the `oauth_*` tables.
 */
export class SupabaseOAuthStore implements OAuthStore {
     /**
      * @param db - Supabase client with the service role key
      */
     constructor(private readonly db: SupabaseClient = getSupabaseAdmin()) {}

     /** @inheritdoc */
     async findClient(clientId: string): Promise<OAuthClientRecord | null> {
          const { data, error } = await this.db.from('oauth_clients').select('client_id, name, redirect_uris').eq('client_id', clientId).maybeSingle();
          if (error) throw error;
          return data ? { clientId: data.client_id, name: data.name, redirectUris: data.redirect_uris ?? [] } : null;
     }

     /** @inheritdoc */
     async createClient(client: OAuthClientRecord): Promise<void> {
          const { error } = await this.db.from('oauth_clients').insert({ client_id: client.clientId, name: client.name, redirect_uris: client.redirectUris });
          if (error) throw error;
     }

     /** @inheritdoc */
     async createCode(code: Omit<AuthorizationCodeRecord, 'usedAt'>): Promise<void> {
          const { error } = await this.db.from('oauth_authorization_codes').insert({
               code_hash: code.codeHash,
               client_id: code.clientId,
               user_id: code.userId,
               redirect_uri: code.redirectUri,
               code_challenge: code.codeChallenge,
               scope: code.scope,
               board_id: code.boardId,
               expires_at: code.expiresAt.toISOString(),
          });
          if (error) throw error;
     }

     /** @inheritdoc */
     async findCode(codeHash: string): Promise<AuthorizationCodeRecord | null> {
          const { data, error } = await this.db
               .from('oauth_authorization_codes')
               .select('code_hash, client_id, user_id, redirect_uri, code_challenge, scope, board_id, expires_at, used_at')
               .eq('code_hash', codeHash)
               .maybeSingle();
          if (error) throw error;
          if (!data) return null;
          return {
               codeHash: data.code_hash,
               clientId: data.client_id,
               userId: data.user_id,
               redirectUri: data.redirect_uri,
               codeChallenge: data.code_challenge,
               scope: data.scope,
               boardId: data.board_id ?? null,
               expiresAt: new Date(data.expires_at),
               usedAt: data.used_at ? new Date(data.used_at) : null,
          };
     }

     /** @inheritdoc */
     async claimCode(codeHash: string, now: Date): Promise<boolean> {
          const { data, error } = await this.db
               .from('oauth_authorization_codes')
               .update({ used_at: now.toISOString() })
               .eq('code_hash', codeHash)
               .is('used_at', null)
               .gt('expires_at', now.toISOString())
               .select('id');
          if (error) throw error;
          return (data?.length ?? 0) === 1;
     }

     /** @inheritdoc */
     async createToken(token: Omit<TokenRecord, 'id' | 'revokedAt'>): Promise<void> {
          const { error } = await this.db.from('oauth_tokens').insert({
               access_hash: token.accessHash,
               refresh_hash: token.refreshHash,
               client_id: token.clientId,
               user_id: token.userId,
               scope: token.scope,
               board_id: token.boardId,
               access_expires_at: token.accessExpiresAt.toISOString(),
               refresh_expires_at: token.refreshExpiresAt.toISOString(),
          });
          if (error) throw error;
     }

     /** @inheritdoc */
     async findTokenByAccess(accessHash: string): Promise<TokenRecord | null> {
          const { data, error } = await this.db.from('oauth_tokens').select(TOKEN_COLUMNS).eq('access_hash', accessHash).maybeSingle();
          if (error) throw error;
          return data ? toTokenRecord(data as TokenRow) : null;
     }

     /** @inheritdoc */
     async findTokenByRefresh(refreshHash: string): Promise<TokenRecord | null> {
          const { data, error } = await this.db.from('oauth_tokens').select(TOKEN_COLUMNS).eq('refresh_hash', refreshHash).maybeSingle();
          if (error) throw error;
          return data ? toTokenRecord(data as TokenRow) : null;
     }

     /** @inheritdoc */
     async revokeByRefresh(refreshHash: string, now: Date): Promise<boolean> {
          const { data, error } = await this.db
               .from('oauth_tokens')
               .update({ revoked_at: now.toISOString() })
               .eq('refresh_hash', refreshHash)
               .is('revoked_at', null)
               .select('id');
          if (error) throw error;
          return (data?.length ?? 0) === 1;
     }

     /** @inheritdoc */
     async revokeById(tokenId: string, now: Date): Promise<void> {
          const { error } = await this.db.from('oauth_tokens').update({ revoked_at: now.toISOString() }).eq('id', tokenId).is('revoked_at', null);
          if (error) throw error;
     }

     /** @inheritdoc */
     async touchToken(tokenId: string, now: Date): Promise<void> {
          await this.db.from('oauth_tokens').update({ last_used_at: now.toISOString() }).eq('id', tokenId);
     }
}

let service: OAuthService | null = null;

/**
 * Shared OAuth service backed by Supabase.
 *
 * @returns OAuthService singleton
 */
export function getOAuthService(): OAuthService {
     if (!service) service = new OAuthService(new SupabaseOAuthStore());
     return service;
}
