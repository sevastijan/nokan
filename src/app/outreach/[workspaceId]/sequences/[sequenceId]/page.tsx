'use client';

import { use } from 'react';
import OutreachLayout from '@/app/components/Outreach/OutreachLayout';
import CampaignView from '@/app/components/Outreach/CampaignView';

/**
 * One campaign: recipients, mails, sending and results in tabs.
 *
 * @param props.params - Route params with space and campaign ids.
 */
export default function OutreachSequencePage({ params }: { params: Promise<{ workspaceId: string; sequenceId: string }> }) {
     const { workspaceId, sequenceId } = use(params);
     return (
          <OutreachLayout width="full">
               <CampaignView workspaceId={workspaceId} sequenceId={sequenceId} />
          </OutreachLayout>
     );
}
