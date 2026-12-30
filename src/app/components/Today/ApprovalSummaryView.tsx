'use client';

import { useEffect, useState } from 'react';
import { callRpc } from '@/app/store/rpcBaseQuery';
import { findApprovalComment, parseApprovalComment, type ApprovalSummary } from '@/lib/approval-comment';

/** Summary while loading, `null` when the card has none. */
type SummaryState = ApprovalSummary | null | 'loading' | 'failed';

/** What the agent finished, what to check and what it did not check, read from the card's comments. */
export function ApprovalSummaryView({ taskId }: { taskId: string }) {
     const [state, setState] = useState<SummaryState>('loading');

     useEffect(() => {
          let current = true;
          setState('loading');
          callRpc('getTaskComments', taskId)
               .then((comments) => {
                    if (!current) return;
                    const comment = findApprovalComment(comments);
                    setState(comment ? parseApprovalComment(comment.content) : null);
               })
               .catch(() => current && setState('failed'));
          return () => {
               current = false;
          };
     }, [taskId]);

     if (state === 'loading') return <div aria-label="Wczytuję podsumowanie" className="h-28 animate-pulse rounded-xl bg-bg-hover" />;
     if (state === 'failed') return <p className="text-fg-muted">Nie udało się wczytać podsumowania. Otwórz całą kartę.</p>;
     if (!state) return <p className="text-[16px] leading-[25px] text-fg-muted">Agent nie zostawił podsumowania. Szczegóły są w karcie.</p>;

     return (
          <>
               <section className="flex flex-col gap-2">
                    <h3 className="text-heading text-fg">Co jest gotowe</h3>
                    <p className="text-[16px] leading-[25px] break-words whitespace-pre-line text-fg">{state.ready}</p>
               </section>
               {state.checks.length > 0 && (
                    <section className="flex flex-col gap-2">
                         <h3 className="text-heading text-fg">Sprawdź</h3>
                         <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-[15px] leading-[23px] text-fg">
                              {state.checks.map((check, i) => (
                                   <li key={i} className="break-words">
                                        {check}
                                   </li>
                              ))}
                         </ol>
                    </section>
               )}
               <section className="flex flex-col gap-1 rounded-xl bg-bg-hover px-[18px] py-3.5 text-[15px] leading-[23px]">
                    <h3 className="font-semibold text-fg">Czego agent nie sprawdził</h3>
                    <p className="break-words text-fg">{state.gap ?? 'Agent nie podał, czego nie sprawdził.'}</p>
               </section>
          </>
     );
}
