/**
 * Replies inbox of a mailing space: the list, one conversation and the
 * decision about it. Reading is for every member, deciding for senders.
 *
 * @module server/rpc/procedures/outreachReplies
 */

import type { OutreachHandleReplyResult, OutreachReplyList, OutreachReplyOutcome, OutreachReplyThread } from '@/app/types/outreachTypes';
import { procedure } from '../procedure';
import { badRequest } from '../errors';
import { assertOutreachRole, requireId } from '@/server/outreach/access';
import { REPLY_OUTCOMES, handleReply, listReplies, loadReplyEnrollment, replyThread } from '@/server/outreach/replies';

export const outreachReplyProcedures = {
     /** Conversations of a space: those waiting, or all of them (viewers and up). */
     getOutreachReplies: procedure<{ workspaceId: string; filter?: 'open' | 'all' }, OutreachReplyList>(async ({ db, user }, args) => {
          const workspaceId = requireId(args?.workspaceId, 'workspace id');
          await assertOutreachRole(db, user, workspaceId, 'viewer');
          return listReplies(db, workspaceId, args.filter === 'all' ? 'all' : 'open');
     }),

     /** One conversation with its sent mails and answers (viewers and up). */
     getOutreachReply: procedure<string, OutreachReplyThread>(async ({ db, user }, id) => {
          const enrollment = await loadReplyEnrollment(db, requireId(id, 'reply id'));
          await assertOutreachRole(db, user, enrollment.outreach_sequences.workspace_id, 'viewer');
          return replyThread(db, enrollment);
     }),

     /** Stores what a person decided about a conversation: consent, question or refusal (senders). */
     handleOutreachReply: procedure<{ id: string; outcome: OutreachReplyOutcome; sequenceId?: string; confirmed?: boolean }, OutreachHandleReplyResult>(async ({ db, user }, args) => {
          const enrollment = await loadReplyEnrollment(db, requireId(args?.id, 'reply id'));
          await assertOutreachRole(db, user, enrollment.outreach_sequences.workspace_id, 'sender');
          if (!REPLY_OUTCOMES.includes(args.outcome)) throw badRequest('Nieznana decyzja');
          const sequenceId = args.sequenceId === undefined || args.sequenceId === null ? null : requireId(args.sequenceId, 'sequence id');
          return handleReply(db, enrollment, { outcome: args.outcome, sequenceId, confirmed: args.confirmed === true, userId: user.id });
     }),
};
