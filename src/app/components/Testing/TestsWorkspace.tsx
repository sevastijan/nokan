'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, Plus } from 'lucide-react';
import { ListGroup, ListRow, ListSheet, ListTitle, SheetEmpty } from '@/components/layout';
import { Button } from '@/components/ui';
import { useGetTestOverviewQuery } from '@/app/store/apiSlice';
import { useSelectionParam } from '@/app/hooks/useSelectionParam';
import type { OwnerTestRun } from '@/app/types/testingTypes';
import { NewRunDialog } from './NewRunDialog';
import { RunSheet } from './RunSheet';
import { ScenariosDialog } from './ScenariosDialog';

/** One line about the state of a run. */
function runState(run: OwnerTestRun): string {
     const { counts } = run;
     const problems = counts.failed + counts.blocked;
     const progress = run.invite_url ? 'czeka na przyjęcie zaproszenia' : `${counts.total - counts.todo} z ${counts.total}`;
     return [run.tester_name ?? run.tester_email, progress, problems ? `do obejrzenia: ${problems}` : ''].filter(Boolean).join(' · ');
}

/** "Testy" of a project: runs given to people and what they reported. */
export function TestsWorkspace({ boardId }: { boardId: string }) {
     const { data, isLoading } = useGetTestOverviewQuery(boardId, { pollingInterval: 60_000, skipPollingIfUnfocused: true });
     const { selected, select, close } = useSelectionParam('run');
     const [dialog, setDialog] = useState<'run' | 'scenarios' | null>(null);
     const runs = data?.runs ?? [];
     const scenarios = (data?.sections ?? []).reduce((sum, s) => sum + s.counts[0] + s.counts[1] + s.counts[2], 0);
     const open = runs.filter((run) => !run.closed_at);
     const closed = runs.filter((run) => run.closed_at);
     const row = (run: OwnerTestRun) => <ListRow key={run.id} title={run.title} subtitle={runState(run)} selected={run.id === selected} onSelect={() => select(run.id)} />;

     return (
          <>
               <ListSheet
                    label="Testy"
                    header={
                         <>
                              <Link href={`/board/${boardId}`} className="-ml-1 inline-flex h-control-sm items-center gap-1 self-start text-body text-fg-muted hover:text-fg">
                                   <ChevronLeft aria-hidden className="size-4" /> Tablica
                              </Link>
                              <ListTitle
                                   aside={
                                        scenarios > 0 && (
                                             <Button variant="primary" leadingIcon={<Plus />} onClick={() => setDialog('run')}>
                                                  Nowy test
                                             </Button>
                                        )
                                   }
                              >
                                   Testy
                              </ListTitle>
                              <Button variant="soft" className="self-start" onClick={() => setDialog('scenarios')}>
                                   {scenarios ? `Scenariusze: ${scenarios}` : 'Wczytaj scenariusze'}
                              </Button>
                         </>
                    }
                    sheet={
                         selected ? (
                              <RunSheet key={selected} boardId={boardId} runId={selected} onDeleted={close} />
                         ) : (
                              <SheetEmpty title={runs.length ? 'Wybierz test' : 'Nie ma jeszcze testów'}>
                                   {runs.length ? 'Zobaczysz postęp, błędy i zrzuty ekranu.' : scenarios ? 'Kliknij „Nowy test” i podaj e-mail osoby, która ma przeklikać scenariusze.' : 'Wczytaj scenariusze z dokumentacji tego projektu.'}
                              </SheetEmpty>
                         )
                    }
                    sheetKey={selected}
                    open={!!selected}
                    onBack={close}
                    backLabel="Testy"
                    loading={isLoading}
               >
                    {open.length > 0 && <ListGroup title="Otwarte" count={open.length}>{open.map(row)}</ListGroup>}
                    {closed.length > 0 && <ListGroup title="Zamknięte" count={closed.length}>{closed.map(row)}</ListGroup>}
               </ListSheet>
               {dialog === 'run' && data && <NewRunDialog boardId={boardId} sections={data.sections} onClose={() => setDialog(null)} onCreated={(id) => select(id)} />}
               {dialog === 'scenarios' && <ScenariosDialog boardId={boardId} count={scenarios} onClose={() => setDialog(null)} />}
          </>
     );
}
