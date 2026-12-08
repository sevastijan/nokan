/**
 * Suppression list of a space: list, add addresses or domains by hand, remove
 * manual and bounce entries. Entries from the recipient's own decision
 * (unsubscribed, refused) cannot be removed.
 *
 * @module server/rpc/procedures/outreachSuppressions
 */

import type { OutreachSuppression } from '@/app/types/outreachTypes';
import { procedure } from '../procedure';
import { badRequest, notFound } from '../errors';
import { assertOutreachRole, auditOutreach, requireId } from '@/server/outreach/access';
import { addSuppression, stopEnrollmentsFor } from '@/server/outreach/suppression';

const MAX_VALUES = 500;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DOMAIN = /^(?=.{3,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/;

/**
 * Classifies one typed value.
 *
 * @param raw - Address, domain or "@domain".
 * @returns Normalised value and kind, or null when it is neither.
 */
export function parseSuppressionValue(raw: string): { value: string; kind: 'email' | 'domain' } | null {
     const v = raw.trim().toLowerCase().replace(/^@/, '');
     if (EMAIL.test(v)) return { value: v, kind: 'email' };
     if (DOMAIN.test(v)) return { value: v, kind: 'domain' };
     return null;
}

export const outreachSuppressionProcedures = {
     /** Entries of a space, newest first (senders and up). */
     getOutreachSuppressions: procedure<string, OutreachSuppression[]>(async ({ db, user }, workspaceId) => {
          await assertOutreachRole(db, user, workspaceId, 'sender');
          const rows = await db.outreach_suppressions.findMany({ where: { workspace_id: workspaceId }, orderBy: { created_at: 'desc' }, take: 2000 });
          return rows.map((r) => ({ id: r.id, value: r.value, kind: r.kind as OutreachSuppression['kind'], reason: r.reason as OutreachSuppression['reason'], created_at: r.created_at.toISOString() }));
     }),

     /** Adds addresses or domains and stops their running sequences in the space (senders). */
     addOutreachSuppressions: procedure<{ workspaceId: string; values: string[] }, { added: number; invalid: string[] }>(async ({ db, user }, { workspaceId, values }) => {
          await assertOutreachRole(db, user, workspaceId, 'sender');
          if (!Array.isArray(values) || values.length === 0) throw badRequest('Podaj adresy lub domeny');
          if (values.length > MAX_VALUES) throw badRequest(`Najwyżej ${MAX_VALUES} pozycji naraz`);
          const invalid: string[] = [];
          let added = 0;
          for (const raw of values) {
               const parsed = parseSuppressionValue(String(raw ?? ''));
               if (!parsed) {
                    if (String(raw ?? '').trim()) invalid.push(String(raw).slice(0, 100));
                    continue;
               }
               await addSuppression(db, { workspaceId, value: parsed.value, kind: parsed.kind, reason: 'manual', userId: user.id });
               if (parsed.kind === 'email') await stopEnrollmentsFor(db, workspaceId, parsed.value, 'unsubscribed');
               else
                    await db.outreach_enrollments.updateMany({
                         where: { status: { in: ['active', 'paused'] }, outreach_sequences: { workspace_id: workspaceId }, crm_contacts: { email: { endsWith: `@${parsed.value}`, mode: 'insensitive' } } },
                         data: { status: 'unsubscribed', next_send_at: null, updated_at: new Date() },
                    });
               added += 1;
          }
          if (added) await auditOutreach(db, workspaceId, user.id, 'suppression.added', { count: added });
          return { added, invalid };
     }),

     /** Removes a manual or bounce entry (admins). */
     removeOutreachSuppression: procedure<{ workspaceId: string; id: string }, { id: string }>(async ({ db, user }, { workspaceId, id }) => {
          await assertOutreachRole(db, user, workspaceId, 'admin');
          const row = await db.outreach_suppressions.findFirst({ where: { id: requireId(id, 'suppression id'), workspace_id: workspaceId } });
          if (!row) throw notFound('Entry not found');
          if (row.reason === 'unsubscribed' || row.reason === 'refused') throw badRequest('Odbiorca sam zrezygnował. Tego wpisu nie można usunąć.');
          await db.outreach_suppressions.delete({ where: { id: row.id } });
          await auditOutreach(db, workspaceId, user.id, 'suppression.removed', { value: row.value });
          return { id: row.id };
     }),
};
