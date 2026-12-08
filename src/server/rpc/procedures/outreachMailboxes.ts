/**
 * Outreach sender mailboxes: Google OAuth client (owners), list, settings,
 * health check, test e-mail and removal. Connecting happens through the OAuth
 * routes under /api/outreach/google.
 *
 * @module server/rpc/procedures/outreachMailboxes
 */

import type { OutreachGoogleClientInfo, OutreachMailbox, OutreachSendAs } from '@/app/types/outreachTypes';
import { procedure } from '../procedure';
import { badRequest, notFound } from '../errors';
import { serialize } from '@/server/db/serialize';
import type { Db } from '@/server/db/client';
import type { CurrentUser } from '@/server/auth/current-user';
import { assertOwner } from '@/server/auth/access';
import { assertOutreachRole, auditOutreach, requireId, type OutreachRole } from '@/server/outreach/access';
import { describeGoogleClient, saveGoogleClient } from '@/server/outreach/googleConfig';
import { checkMailbox, senderAddress } from '@/server/outreach/mailboxes';
import { driverFor, MailboxAuthError } from '@/server/outreach/drivers';
import { getAppUrl } from '@/app/lib/oauth/config';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Loads a mailbox and checks the caller's role in its space.
 *
 * @param db - Prisma client.
 * @param user - Caller.
 * @param id - Mailbox id.
 * @param min - Weakest role allowed.
 * @returns The mailbox row.
 */
async function loadMailbox(db: Db, user: CurrentUser, id: unknown, min: OutreachRole) {
     const mailbox = await db.outreach_mailboxes.findUnique({ where: { id: requireId(id, 'mailbox id') } });
     if (!mailbox) throw notFound('Mailbox not found');
     await assertOutreachRole(db, user, mailbox.workspace_id, min);
     return mailbox;
}

/**
 * Mailbox row to the API shape, without credentials and the sync cursor.
 *
 * @param row - Mailbox row.
 * @param sent - Messages sent in the last 24 hours.
 * @returns API object.
 */
function toApi(row: Record<string, unknown>, sent: number): OutreachMailbox {
     const rest = { ...row };
     for (const secret of ['credentials', 'sync_cursor', 'created_by']) delete rest[secret];
     return { ...serialize<Omit<OutreachMailbox, 'sent_last_24h'>>('outreach_mailboxes', rest), sent_last_24h: sent };
}

/**
 * Validates the editable fields of a mailbox.
 *
 * @param data - Client data.
 * @returns Data for Prisma.
 */
function mailboxData(data: Partial<OutreachMailbox>): Record<string, unknown> {
     const out: Record<string, unknown> = {};
     if (data.display_name !== undefined) {
          const name = data.display_name ? String(data.display_name).trim().slice(0, 120) : null;
          if (name && /[\r\n<>"]/.test(name)) throw badRequest('Nazwa nadawcy nie może zawierać znaków < > " ani nowych linii');
          out.display_name = name;
     }
     if (data.daily_limit !== undefined) {
          const n = Number(data.daily_limit);
          if (!Number.isInteger(n) || n < 1 || n > 500) throw badRequest('Limit dzienny: od 1 do 500');
          out.daily_limit = n;
     }
     if (data.window_start_hour !== undefined || data.window_end_hour !== undefined) {
          const start = Number(data.window_start_hour);
          const end = Number(data.window_end_hour);
          if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 24 || start >= end) throw badRequest('Okno wysyłki: godzina początku przed godziną końca, 0-24');
          out.window_start_hour = start;
          out.window_end_hour = end;
     }
     if (data.timezone !== undefined) {
          try {
               new Intl.DateTimeFormat('pl-PL', { timeZone: String(data.timezone) });
          } catch {
               throw badRequest('Nieznana strefa czasowa');
          }
          out.timezone = String(data.timezone);
     }
     if (data.signature !== undefined) out.signature = data.signature ? String(data.signature).slice(0, 2000) : null;
     if (data.status !== undefined) {
          if (data.status !== 'active' && data.status !== 'paused') throw badRequest('Status: aktywna albo wstrzymana');
          out.status = data.status;
          if (data.status === 'active') out.status_reason = null;
     }
     return out;
}

export const outreachMailboxProcedures = {
     /** Google OAuth client status for owners (never the secret). */
     getOutreachGoogleClient: procedure<void, OutreachGoogleClientInfo>(async ({ db, user }) => {
          assertOwner(user);
          return { ...(await describeGoogleClient(db)), redirectUri: `${getAppUrl()}/api/outreach/google/callback` };
     }),

     /** Saves the Google OAuth client pasted by an owner. */
     saveOutreachGoogleClient: procedure<{ clientId: string; clientSecret: string }, { configured: true }>(async ({ db, user }, args) => {
          assertOwner(user);
          const clientId = String(args?.clientId ?? '').trim();
          const clientSecret = String(args?.clientSecret ?? '').trim();
          if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(clientId)) throw badRequest('Client ID kończy się na .apps.googleusercontent.com');
          if (clientSecret.length < 10) throw badRequest('Wklej Client secret');
          await saveGoogleClient(db, { clientId, clientSecret });
          return { configured: true };
     }),

     /** Mailboxes of a space with sends in the last 24 hours (viewers and up). */
     getOutreachMailboxes: procedure<string, OutreachMailbox[]>(async ({ db, user }, workspaceId) => {
          await assertOutreachRole(db, user, workspaceId, 'viewer');
          const rows = await db.outreach_mailboxes.findMany({ where: { workspace_id: workspaceId }, orderBy: { created_at: 'asc' } });
          const counts = await db.outreach_messages.groupBy({
               by: ['mailbox_id'],
               where: { direction: 'out', created_at: { gte: new Date(Date.now() - DAY_MS) }, mailbox_id: { in: rows.map((r) => r.id) } },
               _count: { _all: true },
          });
          const sent = new Map(counts.map((c) => [c.mailbox_id, c._count._all]));
          return rows.map((r) => toApi(r, sent.get(r.id) ?? 0));
     }),

     /** Changes sender name, limits, window, signature or pauses a mailbox (admins). */
     updateOutreachMailbox: procedure<{ id: string; data: Partial<OutreachMailbox> }, { id: string }>(async ({ db, user }, { id, data }) => {
          const mailbox = await loadMailbox(db, user, id, 'admin');
          const changes = mailboxData(data ?? {});
          if (data?.send_as !== undefined) {
               const alias = data.send_as ? String(data.send_as).trim().toLowerCase() : '';
               if (!alias || alias === mailbox.email.toLowerCase()) changes.send_as = null;
               else {
                    const allowed = await (await driverFor(db, mailbox)).listSendAs().catch((err: unknown) => {
                         throw badRequest(err instanceof Error ? err.message : 'Nie udało się pobrać aliasów');
                    });
                    if (!allowed.some((a) => a.email === alias)) throw badRequest(`${alias} nie jest zweryfikowanym aliasem "Wyślij jako" tej skrzynki`);
                    changes.send_as = alias;
               }
          }
          await db.outreach_mailboxes.update({ where: { id: mailbox.id }, data: { ...changes, updated_at: new Date() } });
          await auditOutreach(db, mailbox.workspace_id, user.id, 'mailbox.updated', { email: mailbox.email, fields: Object.keys(changes) });
          return { id: mailbox.id };
     }),

     /** Verified "send as" aliases of a mailbox, read from the provider (admins). */
     getOutreachMailboxAliases: procedure<string, OutreachSendAs[]>(async ({ db, user }, id) => {
          const mailbox = await loadMailbox(db, user, id, 'admin');
          try {
               return await (await driverFor(db, mailbox)).listSendAs();
          } catch (err) {
               throw badRequest(err instanceof Error ? err.message : 'Nie udało się pobrać aliasów');
          }
     }),

     /** Disconnects a mailbox (admins). Sent history stays, without the link. */
     removeOutreachMailbox: procedure<string, { id: string }>(async ({ db, user }, id) => {
          const mailbox = await loadMailbox(db, user, id, 'admin');
          await db.outreach_mailboxes.delete({ where: { id: mailbox.id } });
          await auditOutreach(db, mailbox.workspace_id, user.id, 'mailbox.removed', { email: mailbox.email });
          return { id: mailbox.id };
     }),

     /** Checks credentials and SPF/DKIM/DMARC of a mailbox (admins). */
     checkOutreachMailbox: procedure<string, Awaited<ReturnType<typeof checkMailbox>>>(async ({ db, user }, id) => {
          const mailbox = await loadMailbox(db, user, id, 'admin');
          return checkMailbox(db, mailbox.id);
     }),

     /** Sends a test e-mail from the mailbox to the caller (admins). */
     sendOutreachTestEmail: procedure<string, { sentTo: string }>(async ({ db, user }, id) => {
          const mailbox = await loadMailbox(db, user, id, 'admin');
          try {
               const driver = await driverFor(db, mailbox);
               await driver.send({
                    from: senderAddress(mailbox),
                    to: { email: user.email, name: user.name },
                    subject: 'Test skrzynki w Nokan Outreach',
                    text: `To jest test skrzynki ${senderAddress(mailbox).email} z Nokan Outreach.\nJeśli ten mail jest w Odebranych (nie w spamie), skrzynka jest gotowa.${mailbox.signature ? `\n\n${mailbox.signature}` : ''}`,
               });
          } catch (err) {
               if (err instanceof MailboxAuthError) {
                    await db.outreach_mailboxes.update({ where: { id: mailbox.id }, data: { status: 'disconnected', status_reason: err.message } });
               }
               throw badRequest(err instanceof Error ? err.message : 'Nie udało się wysłać');
          }
          await auditOutreach(db, mailbox.workspace_id, user.id, 'mailbox.test_sent', { email: mailbox.email, to: user.email });
          return { sentTo: user.email };
     }),
};
