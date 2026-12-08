/**
 * Connecting Gmail mailboxes and checking their health. Separate from the RPC
 * layer so the OAuth callback route and the procedures share it.
 *
 * @module server/outreach/mailboxes
 */

import type { Db } from '@/server/db/client';
import { auditOutreach } from './access';
import { encryptSecret } from './crypto';
import { checkSenderDomain, type DomainCheck, type TxtResolver } from './dns';
import { driverFor, MailboxAuthError } from './drivers';
import type { FetchLike, GoogleClient } from './drivers/gmail';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';

/** Google's answer to the code exchange. */
interface TokenResponse {
     access_token?: string;
     refresh_token?: string;
     id_token?: string;
     scope?: string;
     error?: string;
     error_description?: string;
}

/**
 * Reads the e-mail claim of an ID token received directly from Google's token
 * endpoint over TLS (OIDC allows skipping the signature check in that case).
 *
 * @param idToken - JWT.
 * @returns Verified e-mail address, lower case.
 * @throws When the token has no verified e-mail.
 */
export function emailFromIdToken(idToken: string): string {
     const payload = JSON.parse(Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString('utf8')) as { email?: string; email_verified?: boolean };
     if (!payload.email || payload.email_verified === false) throw new Error('Google did not return a verified e-mail');
     return payload.email.toLowerCase();
}

/**
 * Exchanges the OAuth code, stores the mailbox (encrypted refresh token) and
 * checks its domain.
 *
 * @param db - Prisma client.
 * @param input - Space, acting user, code, redirect URI and OAuth client.
 * @param deps - fetch and DNS resolver (tests).
 * @returns The mailbox id, its address and the domain check.
 */
export async function connectGmailMailbox(
     db: Db,
     input: { workspaceId: string; userId: string; code: string; redirectUri: string; client: GoogleClient },
     deps: { fetchImpl?: FetchLike; resolveTxt?: TxtResolver } = {},
): Promise<{ id: string; email: string; domain: DomainCheck }> {
     const res = await (deps.fetchImpl ?? fetch)(TOKEN_URL, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ code: input.code, client_id: input.client.clientId, client_secret: input.client.clientSecret, redirect_uri: input.redirectUri, grant_type: 'authorization_code' }).toString(),
     });
     const tokens = (await res.json().catch(() => ({}))) as TokenResponse;
     if (!res.ok || !tokens.id_token) throw new Error(`Google: ${tokens.error_description ?? tokens.error ?? res.status}`);
     if (!tokens.refresh_token) throw new Error('Google nie zwrócił tokenu odświeżania. Odłącz aplikację w koncie Google i podłącz skrzynkę ponownie.');
     const granted = (tokens.scope ?? '').split(' ');
     if (!granted.some((s) => s.endsWith('/gmail.send'))) throw new Error('Brak zgody na wysyłanie poczty (gmail.send). Zaznacz wszystkie uprawnienia na ekranie Google.');

     const email = emailFromIdToken(tokens.id_token);
     const domain = await checkSenderDomain(email.split('@')[1], ['google'], deps.resolveTxt);
     const status = domain.ok ? 'active' : 'error';
     const statusReason = domain.ok ? null : domain.problems.join(' ');
     const credentials = encryptSecret(tokens.refresh_token);
     const row = await db.outreach_mailboxes.upsert({
          where: { workspace_id_email: { workspace_id: input.workspaceId, email } },
          create: { workspace_id: input.workspaceId, provider: 'gmail', email, credentials, status, status_reason: statusReason, created_by: input.userId },
          update: { provider: 'gmail', credentials, status, status_reason: statusReason, sync_cursor: null, updated_at: new Date() },
     });
     await auditOutreach(db, input.workspaceId, input.userId, 'mailbox.connected', { email, dmarc: domain.dmarc, spf: domain.spf, dkim: domain.dkim });
     return { id: row.id, email, domain };
}

/**
 * Verifies a mailbox: credentials work and the domain allows sending. Updates
 * its status (active / error / disconnected); a paused mailbox stays paused.
 *
 * @param db - Prisma client.
 * @param mailboxId - Mailbox.
 * @param resolve - DNS resolver (tests).
 * @returns Status, reason and the domain check.
 */
export async function checkMailbox(db: Db, mailboxId: string, resolve?: TxtResolver): Promise<{ status: string; reason: string | null; domain: DomainCheck }> {
     const mailbox = await db.outreach_mailboxes.findUniqueOrThrow({ where: { id: mailboxId } });
     const domain = await checkSenderDomain((mailbox.send_as || mailbox.email).split('@')[1], ['google'], resolve);
     let status = 'active';
     let reason: string | null = null;
     try {
          const driver = await driverFor(db, mailbox);
          await driver.verify();
          if (!domain.ok) {
               status = 'error';
               reason = domain.problems.join(' ');
          }
     } catch (err) {
          status = err instanceof MailboxAuthError ? 'disconnected' : 'error';
          reason = err instanceof Error ? err.message : String(err);
     }
     if (mailbox.status === 'paused' && status === 'active') status = 'paused';
     await db.outreach_mailboxes.update({ where: { id: mailboxId }, data: { status, status_reason: reason, updated_at: new Date() } });
     return { status, reason, domain };
}

/**
 * Address a mailbox sends from: its "send as" alias when set, else its own address.
 *
 * @param mailbox - Mailbox row.
 * @returns From address.
 */
export function senderAddress(mailbox: { email: string; send_as?: string | null; display_name: string | null }): { email: string; name: string | null } {
     return { email: mailbox.send_as || mailbox.email, name: mailbox.display_name };
}

/**
 * Addresses of the mailbox itself, so its own sent copies are not taken for replies.
 *
 * @param mailbox - Mailbox row.
 * @returns Lower-case addresses.
 */
export function ownAddresses(mailbox: { email: string; send_as?: string | null }): string[] {
     return [mailbox.email, mailbox.send_as].filter((e): e is string => !!e).map((e) => e.trim().toLowerCase());
}
