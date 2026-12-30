/**
 * Minimal Resend client (https://resend.com/docs/api-reference): single and
 * batch sends with plain fetch, so no SDK is needed. The API key is the
 * space's own and comes from {@link getResendKey}.
 *
 * @module server/newsletter/resend
 */

import type { Db } from '@/server/db/client';
import { decryptSecret } from '@/server/outreach/crypto';

const API = 'https://api.resend.com';

/** Largest batch Resend accepts in one call. */
export const RESEND_BATCH_LIMIT = 100;

/** One e-mail for Resend. */
export interface ResendEmail {
     from: string;
     to: string[];
     subject: string;
     html: string;
     text: string;
     reply_to?: string;
     headers?: Record<string, string>;
     tags?: Array<{ name: string; value: string }>;
}

/** Error answered by Resend, with its HTTP status. */
export class ResendError extends Error {
     constructor(
          message: string,
          readonly status: number,
     ) {
          super(message);
          this.name = 'ResendError';
     }
}

/**
 * @param apiKey - Resend key.
 * @param path - API path.
 * @param init - Method, body and extra headers.
 * @returns Parsed JSON answer.
 * @throws ResendError when Resend refuses the call.
 */
async function request<T>(apiKey: string, path: string, init: RequestInit): Promise<T> {
     const res = await fetch(`${API}${path}`, { signal: AbortSignal.timeout(30_000), ...init, headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', ...init.headers } });
     const data = (await res.json().catch(() => ({}))) as { message?: string };
     if (!res.ok) throw new ResendError(data.message || `Resend answered ${res.status}`, res.status);
     return data as T;
}

/**
 * @param apiKey - Resend key.
 * @param path - API path.
 * @param body - JSON body.
 * @param idempotencyKey - Optional Idempotency-Key header.
 * @returns Parsed JSON answer.
 * @throws ResendError when Resend refuses the call.
 */
function post<T>(apiKey: string, path: string, body: unknown, idempotencyKey?: string): Promise<T> {
     return request<T>(apiKey, path, { method: 'POST', body: JSON.stringify(body), headers: idempotencyKey ? { 'idempotency-key': idempotencyKey } : {} });
}

/**
 * Sends one e-mail.
 *
 * @param apiKey - Resend key.
 * @param email - Message.
 * @param idempotencyKey - Key that makes a retried send a no-op for 24 hours.
 * @returns Resend message id.
 */
export async function sendEmail(apiKey: string, email: ResendEmail, idempotencyKey?: string): Promise<string> {
     const data = await post<{ id: string }>(apiKey, '/emails', email, idempotencyKey);
     return data.id;
}

/**
 * Last thing that happened to a sent e-mail (sent, delivered, bounced...). Needs a key with full access.
 *
 * @param apiKey - Resend key.
 * @param id - Resend message id.
 * @returns Resend's `last_event`.
 */
export async function getEmailEvent(apiKey: string, id: string): Promise<string> {
     const data = await request<{ last_event?: string }>(apiKey, `/emails/${encodeURIComponent(id)}`, { method: 'GET' });
     return data.last_event ?? 'sent';
}

/**
 * Domains of the account. Needs a key with full access.
 *
 * @param apiKey - Resend key.
 * @returns Name and status ("verified" when mail may go out from it).
 */
export async function listDomains(apiKey: string): Promise<Array<{ name: string; status: string }>> {
     const data = await request<{ data?: Array<{ name: string; status: string }> }>(apiKey, '/domains', { method: 'GET' });
     return data.data ?? [];
}

/**
 * Sends up to {@link RESEND_BATCH_LIMIT} e-mails in one call; Resend accepts or
 * refuses the batch as a whole.
 *
 * @param apiKey - Resend key.
 * @param emails - Messages.
 * @param idempotencyKey - Key that makes a retried batch a no-op.
 * @returns Resend message ids in the order of `emails`.
 */
export async function sendBatch(apiKey: string, emails: ResendEmail[], idempotencyKey: string): Promise<string[]> {
     if (emails.length > RESEND_BATCH_LIMIT) throw new Error(`At most ${RESEND_BATCH_LIMIT} e-mails per batch`);
     const data = await post<{ data: Array<{ id: string }> }>(apiKey, '/emails/batch', emails, idempotencyKey);
     return data.data.map((d) => d.id);
}

/**
 * @param db - Prisma client.
 * @param workspaceId - Space.
 * @returns The space's Resend key, or null when none is saved.
 */
export async function getResendKey(db: Db, workspaceId: string): Promise<string | null> {
     const ws = await db.outreach_workspaces.findUnique({ where: { id: workspaceId }, select: { newsletter_resend_key: true } });
     return ws?.newsletter_resend_key ? decryptSecret(ws.newsletter_resend_key) : null;
}

/**
 * @param name - Display name or null.
 * @param email - Address.
 * @returns RFC 5322 "From" value.
 */
export function formatFrom(name: string | null, email: string): string {
     if (!name) return email;
     return `"${name.replace(/["\\\r\n]/g, '')}" <${email}>`;
}
