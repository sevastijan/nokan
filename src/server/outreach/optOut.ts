/**
 * Opt-out from outreach e-mail: the public unsubscribe link (and RFC 8058
 * one-click POST) puts the address on the space's suppression list and stops
 * every running sequence of that address in the space.
 *
 * @module server/outreach/optOut
 */

import type { Db } from '@/server/db/client';
import { auditOutreach } from './access';
import { addSuppression, stopEnrollmentsFor } from './suppression';

/** What the confirmation page shows. */
export interface OptOutInfo {
     /** Name of the space (the sender's brand). */
     workspaceName: string;
     privacyUrl: string | null;
     /** Address with the local part partly hidden. */
     maskedEmail: string;
}

/**
 * @param email - Address.
 * @returns E.g. "an***@sala.pl".
 */
export function maskEmail(email: string): string {
     const [local, domain] = email.trim().toLowerCase().split('@');
     if (!domain) return '***';
     return `${local.slice(0, 2)}***@${domain}`;
}

/**
 * Looks up what an unsubscribe link points to.
 *
 * @param db - Prisma client.
 * @param enrollmentId - Enrollment from the verified token.
 * @returns Page data, or null for an unknown or deleted enrollment.
 */
export async function optOutInfo(db: Db, enrollmentId: string): Promise<(OptOutInfo & { email: string; workspaceId: string }) | null> {
     if (!/^[0-9a-f-]{36}$/i.test(enrollmentId)) return null;
     const row = await db.outreach_enrollments.findUnique({
          where: { id: enrollmentId },
          include: { crm_contacts: { select: { email: true } }, outreach_sequences: { include: { outreach_workspaces: { select: { id: true, name: true, privacy_url: true } } } } },
     });
     const email = row?.crm_contacts.email;
     if (!row || !email) return null;
     const ws = row.outreach_sequences.outreach_workspaces;
     return { workspaceId: ws.id, workspaceName: ws.name, privacyUrl: ws.privacy_url, email, maskedEmail: maskEmail(email) };
}

/**
 * Unsubscribes the address behind an enrollment (idempotent).
 *
 * @param db - Prisma client.
 * @param enrollmentId - Enrollment from the verified token.
 * @param source - "link" (page button) or "one_click" (mail client).
 * @returns Page data, or null when the link points to nothing.
 */
export async function optOut(db: Db, enrollmentId: string, source: 'link' | 'one_click'): Promise<OptOutInfo | null> {
     const info = await optOutInfo(db, enrollmentId);
     if (!info) return null;
     const already = await db.outreach_suppressions.findFirst({ where: { workspace_id: info.workspaceId, value: info.email.trim().toLowerCase() } });
     await addSuppression(db, { workspaceId: info.workspaceId, value: info.email, reason: 'unsubscribed' });
     const stopped = await stopEnrollmentsFor(db, info.workspaceId, info.email, 'unsubscribed');
     if (!already) await auditOutreach(db, info.workspaceId, null, 'contact.unsubscribed', { email: info.maskedEmail, source, stopped });
     return { workspaceName: info.workspaceName, privacyUrl: info.privacyUrl, maskedEmail: info.maskedEmail };
}
