'use client';

import { use } from 'react';
import OutreachLayout from '@/app/components/Outreach/OutreachLayout';
import IssueEditor from '@/app/components/Newsletter/IssueEditor';

/**
 * One newsletter issue: template, fields, phone preview, test and send.
 *
 * @param props.params - Route params with space, list and issue ids.
 */
export default function NewsletterIssuePage({ params }: { params: Promise<{ workspaceId: string; listId: string; issueId: string }> }) {
     const { workspaceId, listId, issueId } = use(params);
     return (
          <OutreachLayout width="full">
               <IssueEditor workspaceId={workspaceId} listId={listId} issueId={issueId} />
          </OutreachLayout>
     );
}
