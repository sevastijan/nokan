/**
 * Sending tab of a campaign: what is ready before the start, with the
 * day-by-day forecast.
 *
 * @module server/rpc/procedures/outreachSending
 */

import type { OutreachSendReadiness } from '@/app/types/outreachTypes';
import { procedure } from '../procedure';
import { sendReadiness } from '@/server/outreach/readiness';
import { loadSequence } from './outreachSequences';

export const outreachSendingProcedures = {
     /** Readiness and forecast of a campaign (viewers and up). Read-only. */
     getOutreachSendReadiness: procedure<string, OutreachSendReadiness>(async ({ db, user }, sequenceId) => {
          const seq = await loadSequence(db, user, sequenceId, 'viewer');
          return sendReadiness(db, seq);
     }),
};
