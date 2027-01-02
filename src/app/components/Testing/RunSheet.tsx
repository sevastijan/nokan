'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { RailSection, SheetEmpty, SheetHeading, SheetLayout, SheetLoading } from '@/components/layout';
import { Button, Dialog, SegmentedControl } from '@/components/ui';
import { useCreateTaskFromTestResultMutation, useDeleteTestRunMutation, useGetTestRunQuery, useUpdateTestRunMutation } from '@/app/store/apiSlice';
import type { TestResultView } from '@/app/types/testingTypes';
import { formatRelativeDate } from '@/lib/format-date';
import { taskPath } from '@/lib/task-url';
import { missingShots, readSteps } from '@/lib/test-steps';
import { Thumbnails } from './Screenshots';
import { RunProgress, StatusIcon, STATUS_LABEL } from './status';
import { StepText } from './StepText';

/** Which results are listed. */
type View = 'problems' | 'passed' | 'all';

const isProblem = (r: TestResultView) => r.status === 'failed' || r.status === 'blocked';
const errorText = (error: unknown, fallback: string) => (error as { error?: string }).error || fallback;

/** Props of {@link RunSheet}. */
export interface RunSheetProps {
     boardId: string;
     runId: string;
     onDeleted: () => void;
}

/** One run for its owner: progress, what does not work with pictures, and access of the tester. */
export function RunSheet({ boardId, runId, onDeleted }: RunSheetProps) {
     const { data, error } = useGetTestRunQuery(runId, { pollingInterval: 30_000, skipPollingIfUnfocused: true });
     const [update, { isLoading: updating }] = useUpdateTestRunMutation();
     const [remove, { isLoading: removing }] = useDeleteTestRunMutation();
     const [view, setView] = useState<View>('problems');
     const [confirm, setConfirm] = useState(false);
     const shown = useMemo(() => (data?.results ?? []).filter((r) => view === 'all' || (view === 'passed' ? r.status === 'passed' : isProblem(r))), [data, view]);

     if (error) return <SheetEmpty title="Nie ma takiego testu">Mógł zostać usunięty.</SheetEmpty>;
     if (!data) return <SheetLoading />;
     const { run, instructions } = data;
     const problems = run.counts.failed + run.counts.blocked;

     const copyLink = async () => {
          try {
               await navigator.clipboard.writeText(run.invite_url!);
               toast('Link skopiowany. Działa tylko dla tego adresu e-mail.');
          } catch {
               toast.error('Nie skopiowano linku.');
          }
     };
     const resend = async () => {
          const answer = await update({ id: run.id, resend: true });
          if (!answer.data?.email_sent) toast.error('E-mail nie wyszedł. Skopiuj link i wyślij go sam.');
          else toast(`Wysłane do ${run.tester_email}.`);
     };
     const setClosed = async (closed: boolean) => {
          const answer = await update({ id: run.id, closed });
          if (answer.error) toast.error(errorText(answer.error, 'Nie zapisano.'));
          else toast(closed ? 'Dostęp zamknięty.' : 'Dostęp otwarty.');
     };
     const deleteRun = async () => {
          const answer = await remove(run.id);
          if (answer.error) toast.error(errorText(answer.error, 'Nie usunięto testu.'));
          else onDeleted();
     };

     const rail = (
          <>
               <RailSection title="Kto testuje">
                    <p className="break-words text-fg">{run.tester_name ?? run.tester_email}</p>
                    {run.tester_name && <p className="break-words text-fg-muted">{run.tester_email}</p>}
                    {run.invite_url && !run.closed_at && (
                         <>
                              <p className="text-fg-muted">{run.invite_expired ? 'Zaproszenie wygasło. Wyślij nowe.' : 'Zaproszenie czeka na przyjęcie.'}</p>
                              {!run.invite_expired && (
                                   <Button size="sm" className="self-start" onClick={copyLink}>
                                        Kopiuj link
                                   </Button>
                              )}
                         </>
                    )}
                    {!run.closed_at && (
                         <Button size="sm" className="self-start" disabled={updating} onClick={resend}>
                              {run.invite_url ? 'Wyślij zaproszenie ponownie' : 'Przypomnij e-mailem'}
                         </Button>
                    )}
               </RailSection>
               {instructions && (
                    <RailSection title="Adresy i konta">
                         <p className="break-words whitespace-pre-wrap text-fg-muted">{instructions}</p>
                    </RailSection>
               )}
               <RailSection title="Dostęp">
                    <p className="text-fg-muted">{run.closed_at ? 'Zamknięty. Ta osoba nie widzi już testu.' : 'Otwarty tylko dla tej osoby.'}</p>
                    <Button size="sm" className="self-start" disabled={updating} onClick={() => setClosed(!run.closed_at)}>
                         {run.closed_at ? 'Otwórz ponownie' : 'Zamknij dostęp'}
                    </Button>
                    <Button size="sm" variant="danger" className="self-start" onClick={() => setConfirm(true)}>
                         Usuń test
                    </Button>
               </RailSection>
          </>
     );

     return (
          <SheetLayout rail={rail}>
               <SheetHeading context={`Zlecony ${formatRelativeDate(run.created_at)}${run.finished_at ? ' · skończony' : ''}`}>{run.title}</SheetHeading>
               <RunProgress counts={run.counts} />
               <SegmentedControl<View>
                    aria-label="Które wyniki"
                    value={view}
                    onChange={setView}
                    options={[
                         { value: 'problems', label: `Do obejrzenia ${problems}` },
                         { value: 'passed', label: `Działa ${run.counts.passed}` },
                         { value: 'all', label: `Wszystkie ${run.counts.total}` },
                    ]}
               />
               {shown.length === 0 && <p className="text-body text-fg-muted">{view === 'problems' ? 'Nikt nie zgłosił tu jeszcze błędu.' : 'Jeszcze nic.'}</p>}
               <ul className="flex flex-col">
                    {shown.map((result) => (
                         <ResultItem key={result.id} boardId={boardId} result={result} />
                    ))}
               </ul>
               <Dialog
                    open={confirm}
                    onClose={() => setConfirm(false)}
                    size="confirm"
                    title="Usunąć test?"
                    footer={
                         <>
                              <Button onClick={() => setConfirm(false)}>Anuluj</Button>
                              <Button variant="danger-solid" disabled={removing} onClick={deleteRun}>
                                   Usuń test
                              </Button>
                         </>
                    }
               >
                    <p className="text-body text-fg-muted">Znikną odpowiedzi i zrzuty ekranu. Założone karty zostaną.</p>
               </Dialog>
          </SheetLayout>
     );
}

/** One scenario with the tester's answer. */
function ResultItem({ boardId, result }: { boardId: string; result: TestResultView }) {
     const [createTask, { isLoading }] = useCreateTaskFromTestResultMutation();
     const missing = result.status === 'passed' ? missingShots(result.steps, result.images).length : 0;
     const makeTask = async () => {
          const answer = await createTask(result.id);
          if (answer.error) toast.error(errorText(answer.error, 'Nie założono karty. Spróbuj jeszcze raz.'));
          else toast('Karta założona w pierwszej kolumnie tablicy.');
     };
     return (
          <li className="flex flex-col gap-3 border-b border-border py-5 first:pt-1 last:border-b-0">
               <div className="flex items-start gap-3">
                    <StatusIcon status={result.status} className="mt-1" />
                    <div className="min-w-0 flex-1">
                         <h3 className="text-body font-semibold text-fg">{result.title}</h3>
                         <p className="text-small text-fg-muted">
                              {[result.code, result.part, result.section, STATUS_LABEL[result.status], result.device, missing ? 'bez zrzutu ekranu' : ''].filter(Boolean).join(' · ')}
                         </p>
                    </div>
               </div>
               {result.note && <p className="text-body break-words whitespace-pre-wrap text-fg">{result.note}</p>}
               <Thumbnails images={result.images} label={result.title} />
               <details className="text-body">
                    <summary className="cursor-pointer text-fg-muted hover:text-fg">Kroki i co ma się pokazać</summary>
                    <ol className="mt-2 flex flex-col gap-1.5 text-fg">
                         {readSteps(result.steps).map((step, i) => (
                              <li key={i}>
                                   {step.kind === 'do' ? `${step.no}. ` : 'Zrzut ekranu: '}
                                   <StepText text={step.text} />
                              </li>
                         ))}
                         <li className="font-medium">
                              Ma być: <StepText text={result.expected} />
                         </li>
                    </ol>
               </details>
               {result.task && (
                    <p className="text-body text-fg-muted">
                         Karta:{' '}
                         <Link href={taskPath(boardId, result.task.id)} className="font-medium text-fg underline underline-offset-2">
                              {result.task.title}
                         </Link>
                         {result.task.completed ? ' (gotowe)' : ''}
                    </p>
               )}
               {isProblem(result) && !result.task && (
                    <Button size="sm" className="self-start" disabled={isLoading} onClick={makeTask}>
                         Załóż kartę
                    </Button>
               )}
          </li>
     );
}
