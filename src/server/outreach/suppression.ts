/**
 * Suppression list: addresses and domains that never get outreach e-mail,
 * per space or globally (workspace_id null).
 *
 * @module server/outreach/suppression
 */

import type { Db, DbOrTx } from '@/server/db/client';
import { WAITING_REPLY } from './replyQueue';

/** Why an address is on the list. */
export type SuppressionReason = 'unsubscribed' | 'refused' | 'bounced' | 'manual';

/**
 * @param email - Address.
 * @returns Lower-case address and its domain.
 */
export function normaliseEmail(email: string): { email: string; domain: string } {
     const value = email.trim().toLowerCase();
     return { email: value, domain: value.split('@')[1] ?? '' };
}

/**
 * Suppressed addresses among `emails` for a space (own list plus the global one,
 * by address or by domain).
 *
 * @param db - Prisma client or an open transaction.
 * @param workspaceId - Space.
 * @param emails - Addresses to check.
 * @returns Set of suppressed addresses (lower case).
 */
export async function suppressedAmong(db: DbOrTx, workspaceId: string, emails: string[]): Promise<Set<string>> {
     const list = emails.map(normaliseEmail);
     if (!list.length) return new Set();
     const values = [...new Set(list.flatMap((e) => [e.email, e.domain]).filter(Boolean))];
     const rows = await db.outreach_suppressions.findMany({ where: { value: { in: values }, OR: [{ workspace_id: workspaceId }, { workspace_id: null }] }, select: { value: true, kind: true } });
     const emailHits = new Set(rows.filter((r) => r.kind === 'email').map((r) => r.value));
     const domainHits = new Set(rows.filter((r) => r.kind === 'domain').map((r) => r.value));
     return new Set(list.filter((e) => emailHits.has(e.email) || domainHits.has(e.domain)).map((e) => e.email));
}

/**
 * @param db - Prisma client.
 * @param workspaceId - Space.
 * @param email - Address.
 * @returns Whether the address may not be e-mailed from this space.
 */
export async function isSuppressed(db: DbOrTx, workspaceId: string, email: string): Promise<boolean> {
     return (await suppressedAmong(db, workspaceId, [email])).size > 0;
}

/**
 * Adds an address or domain to a space's list (idempotent).
 *
 * @param db - Prisma client or an open transaction.
 * @param input - Space (null = global), value, kind, reason, author.
 */
export async function addSuppression(db: DbOrTx, input: { workspaceId: string | null; value: string; kind?: 'email' | 'domain'; reason: SuppressionReason; userId?: string | null }): Promise<void> {
     const value = input.value.trim().toLowerCase();
     const existing = await db.outreach_suppressions.findFirst({ where: { workspace_id: input.workspaceId, value } });
     if (existing) return;
     await db.outreach_suppressions.create({ data: { workspace_id: input.workspaceId, value, kind: input.kind ?? 'email', reason: input.reason, created_by: input.userId ?? null } });
}

/**
 * Stops active enrollments of an address in a space's sequences. An
 * unsubscribe also settles the address's waiting replies as a refusal.
 *
 * @param db - Prisma client.
 * @param workspaceId - Space.
 * @param email - Address.
 * @param status - New enrollment status.
 * @returns Number of stopped enrollments.
 */
export async function stopEnrollmentsFor(db: Db, workspaceId: string, email: string, status: 'unsubscribed' | 'bounced' | 'replied'): Promise<number> {
     const { count } = await db.outreach_enrollments.updateMany({
          where: { status: { in: ['active', 'paused'] }, outreach_sequences: { workspace_id: workspaceId }, crm_contacts: { email: { equals: email.trim(), mode: 'insensitive' } } },
          data: { status, next_send_at: null, updated_at: new Date() },
     });
     // Whoever unsubscribed has given the answer: their mail no longer waits for a decision
     if (status === 'unsubscribed') {
          await db.outreach_messages.updateMany({
               where: { ...WAITING_REPLY, outreach_enrollments: { outreach_sequences: { workspace_id: workspaceId }, crm_contacts: { email: { equals: email.trim(), mode: 'insensitive' } } } },
               data: { handled_at: new Date(), outcome: 'refusal' },
          });
     }
     return count;
}
