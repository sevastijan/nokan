'use client';

import Link from 'next/link';
import { signOut, useSession } from 'next-auth/react';
import { RunProgress } from '@/app/components/Testing/status';
import { TesterFrame } from '@/app/components/Testing/TesterFrame';
import { TesterSignIn } from '@/app/components/Testing/TesterSignIn';
import { Button } from '@/components/ui';
import { useGetMyTestRunsQuery } from '@/app/store/apiSlice';

/** Runs given to the signed-in person. */
export default function TestsPage() {
     const { data: session, status } = useSession();
     const { data: runs, isLoading } = useGetMyTestRunsQuery(undefined, { skip: status !== 'authenticated' });

     if (status === 'unauthenticated') {
          return (
               <TesterFrame title="Zaloguj się do testów">
                    <TesterSignIn callbackUrl="/testy" />
               </TesterFrame>
          );
     }
     return (
          <TesterFrame title="Twoje testy">
               {isLoading && <p className="text-fg-muted">Wczytuję…</p>}
               {runs?.length === 0 && <p className="text-body text-fg-muted">Nie masz teraz nic do sprawdzenia. Gdy ktoś poprosi Cię o test, dostaniesz e-mail.</p>}
               {runs && runs.length > 0 && (
                    <ul className="flex flex-col gap-3">
                         {runs.map((run) => (
                              <li key={run.id}>
                                   <Link href={`/testy/${run.id}`} className="flex flex-col gap-3 rounded-xl border border-border p-4 transition-colors hover:bg-bg-hover focus-visible:outline-2">
                                        <span className="text-heading text-fg">{run.title}</span>
                                        <RunProgress counts={run.counts} />
                                   </Link>
                              </li>
                         ))}
                    </ul>
               )}
               <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-small text-fg-muted">
                    <span className="min-w-0 truncate">{session?.user?.email}</span>
                    <Button size="sm" onClick={() => signOut({ callbackUrl: '/testy' })}>
                         Wyloguj się
                    </Button>
               </div>
          </TesterFrame>
     );
}
