'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { ListGroup, ListRow, ListSheet, ListTitle, SheetEmpty, SheetHeading, SheetLayout, SheetLoading } from '@/components/layout';
import { Button, Field, Input } from '@/components/ui';
import { useGetMyTestRunQuery } from '@/app/store/apiSlice';
import { useSelectionParam } from '@/app/hooks/useSelectionParam';
import type { TestResultView } from '@/app/types/testingTypes';
import { ScenarioSheet } from './ScenarioSheet';
import { RunProgress, StatusIcon } from './status';

/** Place in the browser where the device of a run is remembered. */
const deviceKey = (runId: string) => `nokan-test-device:${runId}`;

/** Results grouped by part and section, in the order of the documents. */
function groupResults(results: TestResultView[]): Array<{ title: string; items: TestResultView[] }> {
     const groups = new Map<string, TestResultView[]>();
     for (const result of results) {
          const title = result.part === result.section ? result.part : `${result.part}: ${result.section}`;
          groups.set(title, [...(groups.get(title) ?? []), result]);
     }
     return [...groups].map(([title, items]) => ({ title, items }));
}

/** The tester's screen: scenarios on the left, the current one on the sheet. */
export function TesterRun({ runId }: { runId: string }) {
     const { data, isLoading, error } = useGetMyTestRunQuery(runId);
     const { selected, select, close } = useSelectionParam('s');
     const [device, setDevice] = useState('');
     useEffect(() => setDevice(localStorage.getItem(deviceKey(runId)) ?? ''), [runId]);
     const changeDevice = (value: string) => {
          setDevice(value);
          localStorage.setItem(deviceKey(runId), value);
     };

     const results = useMemo(() => data?.results ?? [], [data]);
     const groups = useMemo(() => groupResults(results), [results]);
     const index = results.findIndex((r) => r.id === selected);
     const current = results[index];
     const firstOpen = results.find((r) => r.status === 'todo');

     /** Next unanswered scenario after the current one, then from the beginning; the end screen when there is none. */
     const next = () => {
          const rest = [...results.slice(index + 1), ...results.slice(0, index)];
          select(rest.find((r) => r.status === 'todo')?.id ?? 'koniec');
     };

     // First visit: the instructions come before the list, also on a phone where the list fills the screen
     const fresh = !!data && !selected && data.run.counts.todo === data.run.counts.total;
     useEffect(() => {
          if (fresh) select('start');
          // Only when the run opens; going back to the list must stay possible
          // eslint-disable-next-line react-hooks/exhaustive-deps
     }, [!!data]);

     let sheet = <SheetLoading />;
     if (error) {
          sheet = (
               <SheetEmpty title="Ten test jest niedostępny">
                    Osoba, która go zleciła, mogła go zamknąć. <Link href="/testy" className="font-medium text-fg underline">Twoje testy</Link>
               </SheetEmpty>
          );
     } else if (data && current) {
          sheet = <ScenarioSheet key={current.id} result={current} position={index + 1} total={results.length} device={device} onDone={next} />;
     } else if (data) {
          // The instructions stay reachable after the last answer
          const finished = !firstOpen && selected !== 'start';
          const started = data.run.counts.todo < data.run.counts.total;
          sheet = (
               <SheetLayout
                    bar={
                         firstOpen && (
                              <Button variant="primary" size="lg" className="max-md:flex-1" disabled={!device.trim()} onClick={() => select(firstOpen.id)}>
                                   {started ? 'Wróć do sprawdzania' : 'Zacznij'}
                              </Button>
                         )
                    }
               >
                    <SheetHeading>{finished ? 'Gotowe, dziękujemy' : data.run.title}</SheetHeading>
                    {finished ? (
                         <p className="text-[16px] leading-7 text-fg">Wszystko sprawdzone i wysłane. Nic więcej nie trzeba robić. Każdą odpowiedź możesz jeszcze zmienić, wybierając ją z listy.</p>
                    ) : (
                         <>
                              <ol className="flex list-decimal flex-col gap-2 pl-5 text-[16px] leading-7 text-fg">
                                   <li>Dostajesz jedno zadanie naraz: co kliknąć, co wpisać i co ma się pokazać.</li>
                                   <li>
                                        Tekst w ramce możesz skopiować jednym kliknięciem. Nazwy przycisków są <strong className="font-semibold">pogrubione</strong>.
                                   </li>
                                   <li>
                                        Jeśli widzisz to, co trzeba, kliknij <strong className="font-semibold">Działa</strong>. Jeśli nie, kliknij <strong className="font-semibold">Nie działa</strong> i napisz, co się stało.
                                   </li>
                                   <li>Gdy zobaczysz prośbę o zrzut ekranu, zrób go i dodaj w tym miejscu. Na komputerze możesz go też wkleić (Ctrl+V, na Macu Cmd+V).</li>
                                   <li>Możesz przerwać w każdej chwili. Wszystko się zapisuje.</li>
                              </ol>
                              {data.instructions && (
                                   <section className="flex flex-col gap-1.5 rounded-xl bg-bg-hover p-4">
                                        <h3 className="text-heading text-fg">Adresy i konta</h3>
                                        <p className="text-[16px] leading-7 break-words whitespace-pre-wrap text-fg">{data.instructions}</p>
                                   </section>
                              )}
                              <Field label="Na czym sprawdzasz?" htmlFor="test-device" help="Urządzenie i przeglądarka. Wpisujesz raz.">
                                   <Input id="test-device" value={device} maxLength={120} placeholder="np. iPhone 14 albo laptop z Chrome" onChange={(event) => changeDevice(event.target.value)} />
                              </Field>
                         </>
                    )}
               </SheetLayout>
          );
     }

     return (
          <ListSheet
               label="Lista zadań"
               header={
                    <>
                         <Link href="/testy" className="-ml-1 inline-flex h-control-sm items-center gap-1 self-start text-body text-fg-muted hover:text-fg">
                              <ChevronLeft aria-hidden className="size-4" /> Twoje testy
                         </Link>
                         <ListTitle>{data?.run.title ?? 'Test'}</ListTitle>
                         {data && <RunProgress counts={data.run.counts} />}
                         {data && (
                              <Button variant="soft" className="self-start" onClick={() => select('start')}>
                                   Instrukcja, adresy i konta
                              </Button>
                         )}
                    </>
               }
               sheet={sheet}
               sheetKey={selected}
               open={!!selected}
               onBack={close}
               backLabel="Lista"
               loading={isLoading}
          >
               {groups.map((group) => (
                    <ListGroup key={group.title} title={group.title} count={group.items.length}>
                         {group.items.map((result) => (
                              <ListRow key={result.id} leading={<StatusIcon status={result.status} />} title={result.title} wrap selected={result.id === selected} onSelect={() => select(result.id)} />
                         ))}
                    </ListGroup>
               ))}
          </ListSheet>
     );
}
