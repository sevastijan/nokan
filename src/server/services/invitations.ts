/**
 * Board invitations: send (with e-mail), look up by token, accept, list and
 * cancel. Inviting, listing and cancelling need access to the board;
 * accepting needs only the token and a signed-in user.
 *
 * @module server/services/invitations
 */

import type { Db } from '@/server/db/client';
import type { CurrentUser } from '@/server/auth/current-user';
import { assertBoardAccess } from '@/server/auth/access';
import { RpcError, badRequest, notFound } from '@/server/rpc/errors';
import { serialize } from '@/server/db/serialize';
import { boardInvitationTemplate, htmlToPlainText } from '@/app/lib/email/templates';

/** Sends one e-mail; returns an error message on failure. */
export type InvitationMailer = (mail: { to: string; replyTo: string; subject: string; html: string; text: string }) => Promise<{ error?: string }>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROLES = ['MEMBER', 'PROJECT_MANAGER', 'CLIENT'];

/**
 * Public base URL for invitation links. Links are opened by someone else, so a
 * localhost URL from a dev environment would be dead on arrival.
 *
 * @returns App URL
 */
export function invitationBaseUrl(): string {
     const configured = process.env.NEXT_PUBLIC_APP_URL;
     return configured && !configured.includes('localhost') ? configured.replace(/\/+$/, '') : 'https://nokan.nkdlab.space';
}

/**
 * Sends an invitation e-mail through Resend.
 *
 * @param mail - Message
 * @returns Error message, if any
 */
export const resendMailer: InvitationMailer = async (mail) => {
     const { Resend } = await import('resend');
     const resend = new Resend(process.env.RESEND_API_KEY);
     const { error } = await resend.emails.send({ from: process.env.EMAIL_FROM || 'noreply@example.com', ...mail });
     return error ? { error: error.message } : {};
};

/**
 * Invites an e-mail address to a board and sends the link.
 *
 * @param db - Prisma client
 * @param user - Inviter (needs board access)
 * @param input - Board, e-mail and role
 * @param mailer - E-mail sender
 * @returns Invitation, link and whether the e-mail went out
 */
export async function sendInvitation(db: Db, user: CurrentUser, input: { boardId?: unknown; email?: unknown; role?: unknown }, mailer: InvitationMailer = resendMailer) {
     if (typeof input.boardId !== 'string' || typeof input.email !== 'string' || !input.boardId || !input.email) throw badRequest('boardId and email are required');
     const email = input.email.trim().toLowerCase();
     if (!EMAIL_PATTERN.test(email)) throw badRequest('Invalid email address');
     if (user.email.toLowerCase() === email) throw badRequest('Nie możesz zaprosić samego siebie');
     const role = typeof input.role === 'string' && ROLES.includes(input.role) ? input.role : 'MEMBER';

     const board = await db.boards.findUnique({ where: { id: input.boardId }, select: { id: true, title: true } }).catch(() => null);
     if (!board) throw notFound('Board not found');
     await assertBoardAccess(db, user, board.id).catch(() => {
          throw new RpcError(403, 'No permission to invite to this board');
     });

     const alreadyMember = await db.team_members.findFirst({ where: { users: { email: { equals: email, mode: 'insensitive' } }, teams: { board_id: board.id } }, select: { id: true } });
     if (alreadyMember) throw new RpcError(409, 'Ten użytkownik jest już członkiem tej tablicy');

     let invitation: { id: string; token: string };
     try {
          invitation = await db.board_invitations.create({ data: { board_id: board.id, email, invited_by: user.id, role }, select: { id: true, token: true } });
     } catch (err) {
          if ((err as { code?: string }).code === 'P2002') throw new RpcError(409, 'Zaproszenie dla tego adresu email już zostało wysłane');
          throw err;
     }

     const inviter = await db.users.findUnique({ where: { id: user.id }, select: { name: true, custom_name: true } });
     const inviterName = inviter?.custom_name || inviter?.name || 'Użytkownik';
     const inviteUrl = `${invitationBaseUrl()}/invite/${invitation.token}`;
     const title = board.title ?? 'Tablica';
     const html = boardInvitationTemplate(title, inviterName, inviteUrl);
     // A text part and a Reply-To pointing at a real person both lower the spam score
     const sent = await mailer({ to: email, replyTo: user.email, subject: `${inviterName} zaprasza Cię do tablicy "${title}"`, html, text: htmlToPlainText(html) }).catch((err: unknown) => ({
          error: err instanceof Error ? err.message : 'send failed',
     }));
     if (sent.error) console.error('[invitations] e-mail error:', sent.error);

     // The invitation exists either way; the link is returned so it can be shared manually
     return { success: true, emailSent: !sent.error, emailError: sent.error, inviteUrl, invitation };
}

/**
 * @param db - Prisma client
 * @param id - Invitation id
 * @param status - Current status
 * @param expiresAt - Expiry
 * @returns Whether the invitation is pending and not expired (expired ones are marked)
 */
async function checkPending(db: Db, id: string, status: string | null, expiresAt: Date | null): Promise<'pending' | 'already_used' | 'expired'> {
     if (status === 'accepted') return 'already_used';
     if (status !== 'pending') return 'expired';
     if (expiresAt && expiresAt < new Date()) {
          await db.board_invitations.update({ where: { id }, data: { status: 'expired' } });
          return 'expired';
     }
     return 'pending';
}

/**
 * @param token - Invitation token
 * @returns Whether the token has the shape of one (UUID)
 */
function isToken(token: string): boolean {
     return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token);
}

/**
 * Describes an invitation for the invite page (no sign-in needed).
 *
 * @param db - Prisma client
 * @param token - Invitation token
 * @returns Status, and for a pending invitation the board and inviter names
 */
export async function describeInvitation(db: Db, token: string) {
     if (!isToken(token)) throw notFound('Invitation not found');
     const inv = await db.board_invitations.findUnique({
          where: { token },
          include: { boards: { select: { title: true } }, users: { select: { name: true, custom_name: true } } },
     });
     if (!inv) throw notFound('Invitation not found');
     const status = await checkPending(db, inv.id, inv.status, inv.expires_at);
     if (status !== 'pending') return { status };
     return {
          status,
          boardName: inv.boards.title || 'Tablica',
          inviterName: inv.users.custom_name || inv.users.name || 'Użytkownik',
          email: inv.email,
          boardId: inv.board_id,
          role: inv.role,
     };
}

/**
 * Adds the signed-in user to the invitation's board team.
 *
 * @param db - Prisma client
 * @param user - Accepting user
 * @param token - Invitation token
 * @returns Board id
 */
export async function acceptInvitation(db: Db, user: CurrentUser, token: string): Promise<{ success: true; boardId: string }> {
     if (!isToken(token)) throw notFound('Invitation not found');
     const inv = await db.board_invitations.findUnique({ where: { token }, include: { boards: { select: { title: true } } } });
     if (!inv) throw notFound('Invitation not found');
     const status = await checkPending(db, inv.id, inv.status, inv.expires_at);
     if (status !== 'pending') throw badRequest(status === 'expired' ? 'Invitation expired' : 'Invitation already used or expired');

     await db.$transaction(async (tx) => {
          // Single use: only the request that flips pending -> accepted adds the member
          const { count } = await tx.board_invitations.updateMany({ where: { id: inv.id, status: 'pending' }, data: { status: 'accepted' } });
          if (count === 0) throw badRequest('Invitation already used or expired');
          const team = (await tx.teams.findFirst({ where: { board_id: inv.board_id }, select: { id: true } })) ?? (await tx.teams.create({ data: { board_id: inv.board_id, name: inv.boards.title || 'Team' }, select: { id: true } }));
          const member = await tx.team_members.findFirst({ where: { team_id: team.id, user_id: user.id }, select: { id: true } });
          if (!member) await tx.team_members.create({ data: { team_id: team.id, user_id: user.id } });
     });
     return { success: true, boardId: inv.board_id };
}

/**
 * @param db - Prisma client
 * @param user - Caller (needs board access)
 * @param boardId - Board
 * @returns Pending invitations, newest first
 */
export async function listBoardInvitations(db: Db, user: CurrentUser, boardId: string) {
     if (!boardId) throw badRequest('boardId is required');
     await assertBoardAccess(db, user, boardId);
     const rows = await db.board_invitations.findMany({ where: { board_id: boardId, status: 'pending' }, orderBy: { created_at: 'desc' } });
     return serialize('board_invitations', rows);
}

/**
 * @param db - Prisma client
 * @param user - Caller (needs access to the invitation's board)
 * @param invitationId - Invitation
 * @returns { success: true }
 */
export async function cancelInvitation(db: Db, user: CurrentUser, invitationId: string): Promise<{ success: true }> {
     if (!invitationId) throw badRequest('invitationId is required');
     const inv = await db.board_invitations.findUnique({ where: { id: invitationId }, select: { board_id: true } }).catch(() => null);
     if (!inv) throw notFound('Invitation not found');
     await assertBoardAccess(db, user, inv.board_id);
     await db.board_invitations.update({ where: { id: invitationId }, data: { status: 'expired' } });
     return { success: true };
}
