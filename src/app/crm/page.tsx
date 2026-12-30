import { Suspense } from 'react';
import CrmLayout from '@/app/components/CRM/CrmLayout';
import { LeadsWorkspace } from '@/app/components/Leads/LeadsWorkspace';

/** "Leady": who to call and when. */
export default function CrmPage() {
     return (
          <CrmLayout bare>
               <Suspense>
                    <LeadsWorkspace />
               </Suspense>
          </CrmLayout>
     );
}
