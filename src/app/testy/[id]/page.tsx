'use client';

import { Suspense } from 'react';
import { useParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { TesterFrame } from '@/app/components/Testing/TesterFrame';
import { TesterRun } from '@/app/components/Testing/TesterRun';
import { TesterSignIn } from '@/app/components/Testing/TesterSignIn';

/** One run, clicked through scenario by scenario. */
export default function TestRunPage() {
     const { id } = useParams<{ id: string }>();
     const { status } = useSession();
     if (status === 'unauthenticated') {
          return (
               <TesterFrame title="Zaloguj się do testów">
                    <TesterSignIn callbackUrl={`/testy/${id}`} />
               </TesterFrame>
          );
     }
     return <Suspense>{status === 'authenticated' && <TesterRun runId={id} />}</Suspense>;
}
