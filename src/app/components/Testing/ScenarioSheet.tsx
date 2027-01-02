'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { SheetHeading, SheetLayout } from '@/components/layout';
import { Button, Dialog, GrowingTextarea } from '@/components/ui';
import { useSaveTestResultMutation } from '@/app/store/apiSlice';
import type { TestResultView, TestStatus } from '@/app/types/testingTypes';
import { missingShots, readSteps } from '@/lib/test-steps';
import { ShotSlot, useScreenshots } from './Screenshots';
import { StatusIcon, STATUS_LABEL } from './status';
import { StepText } from './StepText';

/** Props of {@link ScenarioSheet}. */
export interface ScenarioSheetProps {
     result: TestResultView;
     /** Position in the run, from 1. */
     position: number;
     total: number;
     /** What the tester works on, saved with the result. */
     device: string;
     /** Called after a saved answer. */
     onDone: () => void;
}

/** One scenario: what to click and type, places for screenshots and the answer. */
export function ScenarioSheet({ result, position, total, device, onDone }: ScenarioSheetProps) {
     const [save, { isLoading: saving }] = useSaveTestResultMutation();
     const shots = useScreenshots(result.id);
     // The answer being described: a failure needs a few words
     const [describing, setDescribing] = useState<'failed' | 'blocked' | null>(null);
     const [note, setNote] = useState(result.note ?? '');
     const [changing, setChanging] = useState(result.status === 'todo');
     const [askShots, setAskShots] = useState(false);
     const noteRef = useRef<HTMLTextAreaElement>(null);
     const steps = readSteps(result.steps);
     const missing = missingShots(result.steps, result.images);
     const own = result.images.filter((image) => image.slot === null);

     useEffect(() => {
          if (describing) {
               noteRef.current?.focus({ preventScroll: true });
               noteRef.current?.scrollIntoView({ block: 'center' });
          }
     }, [describing]);

     // A screenshot pasted with Ctrl+V goes to the first empty place, or to the description of a failure
     useEffect(() => {
          const paste = (event: ClipboardEvent) => {
               const files = [...(event.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
               if (files.length === 0) return;
               event.preventDefault();
               void shots.add(files, describing ? null : (missing[0]?.slot ?? null));
          };
          window.addEventListener('paste', paste);
          return () => window.removeEventListener('paste', paste);
     });

     const answer = async (status: TestStatus) => {
          const saved = await save({ result_id: result.id, status, note: status === 'passed' ? null : note, device });
          if (saved.error) {
               toast.error((saved.error as { error?: string }).error || 'Nie zapisano. Spróbuj jeszcze raz.');
               return;
          }
          onDone();
     };
     const pass = () => (missing.length > 0 ? setAskShots(true) : void answer('passed'));

     let bar;
     if (describing) {
          bar = (
               <>
                    <Button variant="primary" size="lg" disabled={saving || shots.sending || !note.trim()} onClick={() => answer(describing)}>
                         Zapisz i dalej
                    </Button>
                    <Button size="lg" disabled={saving} onClick={() => setDescribing(null)}>
                         Wróć
                    </Button>
               </>
          );
     } else if (changing) {
          bar = (
               <>
                    <Button variant="primary" size="lg" className="max-md:flex-1" disabled={saving || shots.sending} onClick={pass}>
                         Działa
                    </Button>
                    <Button variant="danger" size="lg" className="max-md:flex-1" disabled={saving} onClick={() => setDescribing('failed')}>
                         Nie działa
                    </Button>
                    <Button variant="ghost" size="lg" className="max-md:w-full" disabled={saving} onClick={() => setDescribing('blocked')}>
                         Nie da się sprawdzić
                    </Button>
               </>
          );
     } else {
          bar = (
               <>
                    <Button variant="primary" size="lg" onClick={onDone}>
                         Dalej
                    </Button>
                    <Button size="lg" onClick={() => setChanging(true)}>
                         Zmień odpowiedź
                    </Button>
               </>
          );
     }

     return (
          <SheetLayout bar={bar}>
               <SheetHeading context={`${position} z ${total} · ${result.part} · ${result.section}`}>{result.title}</SheetHeading>

               {result.status !== 'todo' && (
                    <p className="flex items-center gap-2 text-body text-fg">
                         <StatusIcon status={result.status} /> Twoja odpowiedź: <strong className="font-semibold">{STATUS_LABEL[result.status]}</strong>
                    </p>
               )}

               {(result.role || result.before) && (
                    <div className="flex flex-col gap-1.5 rounded-xl bg-bg-hover p-4 text-[16px] leading-6 text-fg">
                         <h3 className="font-semibold">Zanim zaczniesz</h3>
                         {result.role && (
                              <p>
                                   Zaloguj się na konto: <strong className="font-semibold">{result.role}</strong>.
                              </p>
                         )}
                         {result.before && (
                              <p>
                                   <StepText text={result.before} />
                              </p>
                         )}
                    </div>
               )}

               <section className="flex flex-col gap-3">
                    <h3 className="text-heading text-fg">Zrób po kolei</h3>
                    <ol className="flex flex-col gap-3.5">
                         {steps.map((step) =>
                              step.kind === 'do' ? (
                                   <li key={`do-${step.no}`} className="flex gap-3 text-[16px] leading-7 text-fg">
                                        <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-bg-active text-small font-semibold tabular-nums">{step.no}</span>
                                        <span className="min-w-0 flex-1 break-words">
                                             <StepText text={step.text} />
                                        </span>
                                   </li>
                              ) : (
                                   <li key={`shot-${step.slot}`} className="md:ml-9">
                                        <ShotSlot
                                             text={step.text}
                                             images={result.images.filter((image) => image.slot === step.slot)}
                                             sending={shots.sending}
                                             onAdd={(files) => void shots.add(files, step.slot)}
                                             onRemove={shots.remove}
                                        />
                                   </li>
                              ),
                         )}
                    </ol>
               </section>

               <section className="flex flex-col gap-1.5">
                    <h3 className="text-heading text-fg">Co ma się pokazać</h3>
                    <p className="text-[16px] leading-7 text-fg">
                         <StepText text={result.expected} />
                    </p>
               </section>

               {(describing || result.note || own.length > 0) && (
                    <section className="flex flex-col gap-3 border-t border-border pt-5">
                         <label htmlFor="test-note" className="text-heading text-fg">
                              {(describing ?? result.status) === 'blocked' ? 'Dlaczego nie da się tego sprawdzić?' : 'Co się stało?'}
                         </label>
                         {describing && <p className="text-body text-fg-muted">Napisz własnymi słowami: przy którym kroku i co widzisz na ekranie.</p>}
                         <GrowingTextarea
                              id="test-note"
                              ref={noteRef}
                              value={note}
                              readOnly={!describing}
                              onChange={(event) => setNote(event.target.value)}
                              maxLength={4000}
                              placeholder="np. Po kliknięciu „Zapisz” w kroku 5 nic się nie dzieje"
                              className="min-h-28 rounded-xl border border-border-control px-3.5 py-3 text-[16px] leading-6 text-fg placeholder:text-fg-subtle focus-visible:outline-2"
                         />
                         <ShotSlot images={own} sending={shots.sending} onAdd={(files) => void shots.add(files, null)} onRemove={shots.remove} />
                    </section>
               )}

               <Dialog
                    open={askShots}
                    onClose={() => setAskShots(false)}
                    size="confirm"
                    title="Brakuje zrzutu ekranu"
                    footer={
                         <>
                              <Button
                                   onClick={() => {
                                        setAskShots(false);
                                        void answer('passed');
                                   }}
                              >
                                   Pomiń zrzut
                              </Button>
                              <Button variant="primary" onClick={() => setAskShots(false)}>
                                   Dodam zrzut
                              </Button>
                         </>
                    }
               >
                    <ul className="flex flex-col gap-1.5 text-body text-fg">
                         {missing.map((shot) => (
                              <li key={shot.slot}>Ma być widać: {shot.text}</li>
                         ))}
                    </ul>
               </Dialog>
          </SheetLayout>
     );
}
