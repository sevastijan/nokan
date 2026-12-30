'use client';

import { use } from 'react';
import OutreachLayout from '@/app/components/Outreach/OutreachLayout';
import WorkspaceView from '@/app/components/Outreach/WorkspaceView';

/**
 * One outreach space.
 *
 * @param props.params - Route params with the space id.
 */
export default function OutreachWorkspacePage({ params }: { params: Promise<{ workspaceId: string }> }) {
     const { workspaceId } = use(params);
     return (
          <OutreachLayout width="full">
               <WorkspaceView workspaceId={workspaceId} />
          </OutreachLayout>
     );
}
