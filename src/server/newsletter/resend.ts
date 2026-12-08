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
 * @param body - JSON body.
 * @param idempotencyKey - Optional Idempotency-Key header.
 * @returns Parsed JSON answer.
 * @throws ResendError when Resend refuses the call.
 */
async function post<T>(apiKey: string, path: string, body: unknown, idempotencyKey?: string): Promise<T> {
     const res = await fetch(`${API}${path}`, {
          method: 'POST',
          headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}) },
          body: JSON.stringify(body),
     });
     const data = (await res.json().catch(() => ({}))) as { message?: string };
     if (!res.ok) throw new ResendError(data.message || `Resend answered ${res.status}`, res.status);
     return data as T;
}

/**
 * Sends one e-mail.
 *
 * @param apiKey - Resend key.
 * @param email - Message.
 * @returns Resend message id.
 */
export async function sendEmail(apiKey: string, email: ResendEmail): Promise<string> {
     const data = await post<{ id: string }>(apiKey, '/emails', email);
     return data.id;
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
