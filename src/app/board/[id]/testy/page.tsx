'use client';

import { Suspense } from 'react';
import { useParams } from 'next/navigation';
import { TestsWorkspace } from '@/app/components/Testing/TestsWorkspace';

/** Manual tests of one project. */
export default function BoardTestsPage() {
     const { id } = useParams<{ id: string }>();
     return (
          <Suspense>
               <TestsWorkspace boardId={id} />
          </Suspense>
     );
}
