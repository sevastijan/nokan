'use client';

import OutreachLayout from '@/app/components/Outreach/OutreachLayout';
import WorkspaceList from '@/app/components/Outreach/WorkspaceList';

/** Outreach home: list of spaces. */
export default function OutreachPage() {
     return (
          <OutreachLayout>
               <WorkspaceList />
          </OutreachLayout>
     );
}
