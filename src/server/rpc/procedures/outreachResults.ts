/**
 * Results of campaigns and the matters of a space that wait for a person.
 * Read-only; viewers and up.
 *
 * @module server/rpc/procedures/outreachResults
 */

import type { OutreachAttentionItem, OutreachSequenceResults } from '@/app/types/outreachTypes';
import { procedure } from '../procedure';
import { assertOutreachRole, requireId } from '@/server/outreach/access';
import { sequenceResults, workspaceAttention } from '@/server/outreach/results';
import { loadSequence } from './outreachSequences';

export const outreachResultProcedures = {
     /** Numbers, events and next mails of a campaign (viewers and up). */
     getOutreachSequenceResults: procedure<string, OutreachSequenceResults>(async ({ db, user }, sequenceId) => {
          const seq = await loadSequence(db, user, sequenceId, 'viewer');
          return sequenceResults(db, seq);
     }),

     /** Matters of a space that wait for a person (viewers and up). */
     getOutreachAttention: procedure<string, OutreachAttentionItem[]>(async ({ db, user }, workspaceId) => {
          const id = requireId(workspaceId, 'workspace id');
          await assertOutreachRole(db, user, id, 'viewer');
          return workspaceAttention(db, id);
     }),
};
