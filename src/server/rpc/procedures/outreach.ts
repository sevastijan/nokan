/**
 * Outreach (cold mailing): spaces per product, their members and audit log.
 * Every procedure checks membership through server/outreach/access; a Nokan
 * OWNER is admin of every space and the only one who creates or deletes spaces.
 *
 * @module server/rpc/procedures/outreach
 */

import type { OutreachAuditEntry, OutreachMember, OutreachRole, OutreachWorkspace } from '@/app/types/outreachTypes';
import { procedure } from '../procedure';
import { badRequest, notFound } from '../errors';
import { serialize } from '@/server/db/serialize';
import { assertOwner } from '@/server/auth/access';
import { isOwner } from '@/server/auth/current-user';
import { assertOutreachRole, auditOutreach, hasOutreachAccess, isOutreachRole, requireId } from '@/server/outreach/access';
import { waitingReplyCounts } from '@/server/outreach/replyQueue';

const USER_SELECT = { id: true, email: true, name: true } as const;

/**
 * Normalises a space slug: lower case letters, digits and dashes.
 *
 * @param value - Slug or name typed by the user.
 * @returns The slug.
 * @throws 400 when nothing usable is left.
 */
export function toSlug(value: unknown): string {
     const slug = String(value ?? '')
          .normalize('NFD')
          .replace(/[̀-ͯ]/g, '')
          .replace(/ł/g, 'l')
          .replace(/Ł/g, 'l')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 60);
     if (!slug) throw badRequest('Podaj nazwę przestrzeni');
     return slug;
}

/**
 * Validates an optional http(s) URL.
 *
 * @param value - URL typed by the user.
 * @returns The URL, or null when empty.
 * @throws 400 for anything that is not http(s).
 */
function optionalUrl(value: unknown): string | null {
     if (value === null || value === undefined || value === '') return null;
     try {
          const url = new URL(String(value));
          if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('protocol');
          return url.toString();
     } catch {
          throw badRequest('Link do polityki prywatności musi być adresem http(s)');
     }
}

/**
 * Drops columns that hold (encrypted) secrets from a space row before it is
 * serialised for the client. Every member, viewers included, receives the
 * space list, so ciphertext must never travel with it.
 *
 * @param row - Space row as Prisma returns it.
 * @returns The row without its secret columns.
 */
function withoutSecrets<T extends Record<string, unknown>>(row: T): Omit<T, 'newsletter_resend_key' | 'newsletter_webhook_secret'> {
     const { newsletter_resend_key: _key, newsletter_webhook_secret: _secret, ...rest } = row;
     return rest;
}

/**
 * Fields of a space that admins may edit.
 *
 * @param payload - Client data.
 * @returns Data for Prisma.
 */
function workspaceData(payload: Partial<OutreachWorkspace>): Record<string, unknown> {
     const data: Record<string, unknown> = {};
     if (payload.name !== undefined) {
          const name = String(payload.name).trim();
          if (!name) throw badRequest('Podaj nazwę przestrzeni');
          data.name = name.slice(0, 120);
     }
     if (payload.privacy_url !== undefined) data.privacy_url = optionalUrl(payload.privacy_url);
     if (payload.legal_footer !== undefined) data.legal_footer = payload.legal_footer ? String(payload.legal_footer).slice(0, 2000) : null;
     return data;
}

/**
 * Throws 409-like 400 when a change would leave a space without an admin
 * member. Owners are admins anyway, but a space should not depend on that.
 *
 * @param db - Prisma client.
 * @param workspaceId - Space.
 * @param exceptMemberId - Member being demoted or removed.
 */
async function assertKeepsAdmin(db: Parameters<typeof assertOutreachRole>[0], workspaceId: string, exceptMemberId: string): Promise<void> {
     const admins = await db.outreach_members.count({ where: { workspace_id: workspaceId, role: 'admin', NOT: { id: exceptMemberId } } });
     if (admins === 0) throw badRequest('Przestrzeń musi mieć co najmniej jednego admina');
}

export const outreachProcedures = {
     /** Whether the caller sees the outreach module (menu entry). */
     getOutreachAccess: procedure<void, { allowed: boolean; canCreate: boolean }>(async ({ db, user }) => ({
          allowed: await hasOutreachAccess(db, user),
          canCreate: isOwner(user),
     })),

     /** Spaces the caller belongs to (all of them for owners), with the caller's role and counts. */
     getOutreachWorkspaces: procedure<void, OutreachWorkspace[]>(async ({ db, user }) => {
          const owner = isOwner(user);
          const rows = await db.outreach_workspaces.findMany({
               where: owner ? {} : { outreach_members: { some: { user_id: user.id } } },
               orderBy: { name: 'asc' },
               include: {
                    outreach_members: { where: { user_id: user.id }, select: { role: true } },
                    _count: { select: { outreach_members: true, outreach_mailboxes: true, outreach_sequences: true } },
               },
          });
          const waiting = await waitingReplyCounts(db, rows.map((r) => r.id));
          return rows.map(({ outreach_members, _count, ...ws }) => ({
               ...serialize<Omit<OutreachWorkspace, 'my_role' | 'member_count' | 'mailbox_count' | 'sequence_count' | 'reply_count'>>('outreach_workspaces', withoutSecrets(ws)),
               my_role: (owner ? 'admin' : outreach_members[0]?.role) as OutreachRole,
               member_count: _count.outreach_members,
               mailbox_count: _count.outreach_mailboxes,
               sequence_count: _count.outreach_sequences,
               reply_count: waiting.get(ws.id) ?? 0,
          })) as OutreachWorkspace[];
     }),

     /** Creates a space (owners only); the creator becomes its first admin. */
     createOutreachWorkspace: procedure<Partial<OutreachWorkspace>, OutreachWorkspace>(async ({ db, user }, payload) => {
          assertOwner(user);
          const data = workspaceData(payload);
          if (!data.name) throw badRequest('Podaj nazwę przestrzeni');
          const slug = toSlug(payload.slug || data.name);
          if (await db.outreach_workspaces.findUnique({ where: { slug } })) throw badRequest('Przestrzeń o tym adresie już istnieje');
          const ws = await db.outreach_workspaces.create({ data: { ...(data as { name: string }), slug, created_by: user.id } });
          await db.outreach_members.create({ data: { workspace_id: ws.id, user_id: user.id, role: 'admin' } });
          await auditOutreach(db, ws.id, user.id, 'workspace.created', { name: ws.name, slug });
          return { ...serialize<OutreachWorkspace>('outreach_workspaces', withoutSecrets(ws)), my_role: 'admin', member_count: 1, mailbox_count: 0, sequence_count: 0, reply_count: 0 };
     }),

     /** Renames a space or changes its privacy link and legal footer (admins). */
     updateOutreachWorkspace: procedure<{ id: string; data: Partial<OutreachWorkspace> }, { id: string }>(async ({ db, user }, { id, data }) => {
          await assertOutreachRole(db, user, id, 'admin');
          const changes = workspaceData(data ?? {});
          await db.outreach_workspaces.update({ where: { id }, data: { ...changes, updated_at: new Date() } });
          await auditOutreach(db, id, user.id, 'workspace.updated', { fields: Object.keys(changes) });
          return { id };
     }),

     /** Deletes a space with everything in it (owners only). */
     deleteOutreachWorkspace: procedure<string, { id: string }>(async ({ db, user }, id) => {
          assertOwner(user);
          requireId(id);
          await db.outreach_workspaces.deleteMany({ where: { id } });
          return { id };
     }),

     /** Members of a space (admins). */
     getOutreachMembers: procedure<string, OutreachMember[]>(async ({ db, user }, workspaceId) => {
          await assertOutreachRole(db, user, workspaceId, 'admin');
          const rows = await db.outreach_members.findMany({ where: { workspace_id: workspaceId }, orderBy: { created_at: 'asc' }, include: { users: { select: USER_SELECT } } });
          return rows.map(({ users, ...m }) => ({ ...serialize<Omit<OutreachMember, 'user'>>('outreach_members', m), user: users })) as OutreachMember[];
     }),

     /** Adds a Nokan user to a space by e-mail (admins). */
     addOutreachMember: procedure<{ workspaceId: string; email: string; role: OutreachRole }, OutreachMember>(async ({ db, user }, { workspaceId, email, role }) => {
          await assertOutreachRole(db, user, workspaceId, 'admin');
          if (!isOutreachRole(role)) throw badRequest('Nieznana rola');
          const target = await db.users.findUnique({ where: { email: String(email ?? '').trim().toLowerCase() }, select: USER_SELECT });
          if (!target) throw notFound('Nie ma użytkownika Nokana z tym adresem');
          const existing = await db.outreach_members.findUnique({ where: { workspace_id_user_id: { workspace_id: workspaceId, user_id: target.id } } });
          if (existing) throw badRequest('Ta osoba jest już w przestrzeni');
          const row = await db.outreach_members.create({ data: { workspace_id: workspaceId, user_id: target.id, role } });
          await auditOutreach(db, workspaceId, user.id, 'member.added', { email: target.email, role });
          return { ...serialize<Omit<OutreachMember, 'user'>>('outreach_members', row), user: target } as OutreachMember;
     }),

     /** Changes a member's role (admins); a space keeps at least one admin. */
     updateOutreachMemberRole: procedure<{ id: string; role: OutreachRole }, { id: string }>(async ({ db, user }, { id, role }) => {
          const member = await db.outreach_members.findUnique({ where: { id: requireId(id) }, include: { users: { select: { email: true } } } });
          if (!member) throw notFound('Member not found');
          await assertOutreachRole(db, user, member.workspace_id, 'admin');
          if (!isOutreachRole(role)) throw badRequest('Nieznana rola');
          if (member.role === 'admin' && role !== 'admin') await assertKeepsAdmin(db, member.workspace_id, id);
          await db.outreach_members.update({ where: { id }, data: { role } });
          await auditOutreach(db, member.workspace_id, user.id, 'member.role_changed', { email: member.users.email, from: member.role, to: role });
          return { id };
     }),

     /** Removes a member (admins); a space keeps at least one admin. */
     removeOutreachMember: procedure<string, { id: string }>(async ({ db, user }, id) => {
          const member = await db.outreach_members.findUnique({ where: { id: requireId(id) }, include: { users: { select: { email: true } } } });
          if (!member) throw notFound('Member not found');
          await assertOutreachRole(db, user, member.workspace_id, 'admin');
          if (member.role === 'admin') await assertKeepsAdmin(db, member.workspace_id, id);
          await db.outreach_members.delete({ where: { id } });
          await auditOutreach(db, member.workspace_id, user.id, 'member.removed', { email: member.users.email });
          return { id };
     }),

     /** Last 200 audit entries of a space (admins). */
     getOutreachAuditLog: procedure<string, OutreachAuditEntry[]>(async ({ db, user }, workspaceId) => {
          await assertOutreachRole(db, user, workspaceId, 'admin');
          const rows = await db.outreach_audit_log.findMany({ where: { workspace_id: workspaceId }, orderBy: { created_at: 'desc' }, take: 200, include: { users: { select: USER_SELECT } } });
          return rows.map((r) => ({ id: r.id, action: r.action, details: r.details as Record<string, unknown>, created_at: r.created_at.toISOString(), user: r.users }));
     }),
};
