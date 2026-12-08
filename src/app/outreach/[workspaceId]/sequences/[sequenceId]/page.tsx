'use client';

import { use } from 'react';
import OutreachLayout from '@/app/components/Outreach/OutreachLayout';
import SequenceEditor from '@/app/components/Outreach/SequenceEditor';
import RecipientsPanel from '@/app/components/Outreach/RecipientsPanel';

/**
 * Editor of one outreach sequence.
 *
 * @param props.params - Route params with space and sequence ids.
 */
export default function OutreachSequencePage({ params }: { params: Promise<{ workspaceId: string; sequenceId: string }> }) {
     const { workspaceId, sequenceId } = use(params);
     return (
          <OutreachLayout>
               <SequenceEditor workspaceId={workspaceId} sequenceId={sequenceId} recipients={(seq, editable) => <RecipientsPanel workspaceId={workspaceId} sequence={seq} editable={editable} />} />
          </OutreachLayout>
     );
}
