/**
 * Gmail API driver: sends with users.messages.send and reads new mail with
 * users.history.list. Uses plain fetch (no googleapis dependency). Access
 * tokens are refreshed from the stored refresh token and kept in memory.
 *
 * Scopes: gmail.send, gmail.readonly, openid, email.
 *
 * @module server/outreach/drivers/gmail
 */

import { buildRawEmail, newMessageId, type OutgoingEmail } from '../mime';
import { MailboxAuthError, type IncomingEmail, type MailboxDriver, type SendAsAddress, type SentEmail, type SyncResult } from './types';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API = 'https://gmail.googleapis.com/gmail/v1/users/me';

/** Scopes a Gmail mailbox is connected with. */
export const GMAIL_SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/gmail.send', 'https://www.googleapis.com/auth/gmail.readonly'];

/** OAuth client of the outreach Google app. */
export interface GoogleClient {
     clientId: string;
     clientSecret: string;
}

/** fetch, injectable for tests. */
export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * @param buf - Bytes or text.
 * @returns Base64url without padding, as Gmail's `raw` expects.
 */
export function base64url(buf: string | Buffer): string {
     return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Gmail API driver for one mailbox. */
export class GmailApiDriver implements MailboxDriver {
     private accessToken: string | null = null;
     private accessTokenExpires = 0;

     /**
      * @param client - OAuth client.
      * @param refreshToken - Mailbox refresh token (decrypted).
      * @param fromEmail - Mailbox address.
      * @param fetchImpl - fetch implementation.
      */
     constructor(
          private readonly client: GoogleClient,
          private readonly refreshToken: string,
          private readonly fromEmail: string,
          private readonly fetchImpl: FetchLike = fetch,
     ) {}

     /**
      * @returns A valid access token, refreshing it when needed.
      * @throws MailboxAuthError when Google refuses the refresh token.
      */
     private async token(): Promise<string> {
          if (this.accessToken && Date.now() < this.accessTokenExpires - 60_000) return this.accessToken;
          const res = await this.fetchImpl(TOKEN_URL, {
               method: 'POST',
               headers: { 'content-type': 'application/x-www-form-urlencoded' },
               body: new URLSearchParams({ client_id: this.client.clientId, client_secret: this.client.clientSecret, refresh_token: this.refreshToken, grant_type: 'refresh_token' }).toString(),
          });
          const data = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string; error_description?: string };
          if (!res.ok || !data.access_token) {
               if (data.error === 'invalid_grant' || res.status === 400 || res.status === 401) throw new MailboxAuthError(`Google odrzucił dostęp do skrzynki (${data.error ?? res.status}). Podłącz ją ponownie.`);
               throw new Error(`Google token error ${res.status}: ${data.error_description ?? data.error ?? 'unknown'}`);
          }
          this.accessToken = data.access_token;
          this.accessTokenExpires = Date.now() + (data.expires_in ?? 3600) * 1000;
          return this.accessToken;
     }

     /**
      * Calls the Gmail API.
      *
      * @param path - Path under users/me.
      * @param init - Request options.
      * @returns Parsed JSON.
      */
     private async api<T>(path: string, init: RequestInit = {}): Promise<T> {
          const res = await this.fetchImpl(`${API}${path}`, { ...init, headers: { ...(init.headers ?? {}), authorization: `Bearer ${await this.token()}`, 'content-type': 'application/json' } });
          const data = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; code?: number } };
          if (res.status === 401 || res.status === 403) throw new MailboxAuthError(`Gmail odmówił dostępu (${data.error?.message ?? res.status}). Podłącz skrzynkę ponownie.`);
          if (!res.ok) throw new Error(`Gmail API ${res.status}: ${data.error?.message ?? 'unknown error'}`);
          return data;
     }

     async send(mail: OutgoingEmail): Promise<SentEmail> {
          const rfcMessageId = newMessageId(mail.from.email || this.fromEmail);
          const raw = base64url(buildRawEmail(mail, rfcMessageId));
          const body: { raw: string; threadId?: string } = { raw };
          if (mail.threadId) body.threadId = mail.threadId;
          const sent = await this.api<{ id: string; threadId?: string }>('/messages/send', { method: 'POST', body: JSON.stringify(body) });
          return { providerMessageId: sent.id, threadId: sent.threadId ?? null, rfcMessageId };
     }

     async listSendAs(): Promise<SendAsAddress[]> {
          const data = await this.api<{ sendAs?: Array<{ sendAsEmail: string; displayName?: string; isPrimary?: boolean; verificationStatus?: string }> }>('/settings/sendAs');
          return (data.sendAs ?? [])
               .filter((a) => a.isPrimary || a.verificationStatus === 'accepted')
               .map((a) => ({ email: a.sendAsEmail.toLowerCase(), name: a.displayName || null, isPrimary: !!a.isPrimary }));
     }

     async fetchNew(cursor: string | null): Promise<SyncResult> {
          if (!cursor) {
               const profile = await this.api<{ historyId: string }>('/profile');
               return { messages: [], cursor: profile.historyId };
          }
          const ids: string[] = [];
          let pageToken: string | undefined;
          let latest = cursor;
          do {
               const qs = new URLSearchParams({ startHistoryId: cursor, historyTypes: 'messageAdded', labelId: 'INBOX' });
               if (pageToken) qs.set('pageToken', pageToken);
               const page = await this.api<{ history?: Array<{ messagesAdded?: Array<{ message: { id: string } }> }>; historyId?: string; nextPageToken?: string }>(`/history?${qs}`);
               for (const h of page.history ?? []) for (const m of h.messagesAdded ?? []) ids.push(m.message.id);
               if (page.historyId) latest = page.historyId;
               pageToken = page.nextPageToken;
          } while (pageToken);

          const messages: IncomingEmail[] = [];
          for (const id of [...new Set(ids)]) {
               const qs = new URLSearchParams({ format: 'metadata' });
               for (const h of ['From', 'Subject', 'Message-ID', 'In-Reply-To', 'Auto-Submitted', 'Precedence', 'X-Auto-Response-Suppress', 'Content-Type']) qs.append('metadataHeaders', h);
               const msg = await this.api<{ id: string; threadId?: string; snippet?: string; internalDate?: string; payload?: { headers?: Array<{ name: string; value: string }> } }>(`/messages/${id}?${qs}`);
               const header = (name: string) => msg.payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? null;
               const from = header('From') ?? '';
               messages.push({
                    providerMessageId: msg.id,
                    threadId: msg.threadId ?? null,
                    fromEmail: (/<([^>]+)>/.exec(from)?.[1] ?? from).trim().toLowerCase(),
                    subject: header('Subject') ?? '',
                    snippet: msg.snippet ?? '',
                    rfcMessageId: header('Message-ID'),
                    inReplyTo: header('In-Reply-To'),
                    autoSubmitted: header('Auto-Submitted'),
                    precedence: header('Precedence'),
                    xAutoResponseSuppress: header('X-Auto-Response-Suppress'),
                    contentType: header('Content-Type'),
                    receivedAt: msg.internalDate ? new Date(Number(msg.internalDate)) : new Date(),
               });
          }
          return { messages, cursor: latest };
     }

     async verify(): Promise<{ email: string }> {
          const profile = await this.api<{ emailAddress: string }>('/profile');
          return { email: profile.emailAddress.toLowerCase() };
     }
}
