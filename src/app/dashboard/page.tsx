import { Suspense } from 'react';
import { TodayWorkspace } from '@/app/components/Today/TodayWorkspace';

/** "Dziś": the start screen, one queue of what waits for the signed-in person. */
export default function DashboardPage() {
     return (
          <Suspense>
               <TodayWorkspace />
          </Suspense>
     );
}
