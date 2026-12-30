'use client';

import { useState, type ReactNode } from 'react';
import { CalendarClock, Inbox, MessageSquare, MoreHorizontal, Plus, Search, Trash2 } from 'lucide-react';
import Task from '@/app/components/Task';
import TaskHeader from '@/app/components/SingleTaskView/TaskHeader';
import TaskMetadataSidebar from '@/app/components/SingleTaskView/TaskMetadataSidebar';
import AgentBriefSection from '@/app/components/SingleTaskView/AgentBriefSection';
import CompletionCriteria from '@/app/components/SingleTaskView/CompletionCriteria';
import type { AgentBrief, Column } from '@/app/types/globalTypes';
import type { Task as TaskType } from '@/app/types/globalTypes';
import { ListGroup, ListRow, NavIcon, NavItem, PageHeader, ProjectAvatar, SheetHeading, SheetLayout } from '@/components/layout';
import {
     Avatar,
     AvatarEmpty,
     AvatarStack,
     Badge,
     Button,
     Dialog,
     Dot,
     EmptyState,
     Field,
     IconButton,
     Input,
     Kbd,
     PriorityIcon,
     SegmentedControl,
     Select,
     Stat,
     TaskKey,
     Textarea,
     ThemeToggle,
} from '@/components/ui';

/**
 * Titled block of the gallery.
 *
 * @param props.title - Component name.
 * @param props.children - Examples.
 */
function Section({ title, children }: { title: string; children: ReactNode }) {
     return (
          <section className="flex flex-col gap-3 rounded-lg border border-border bg-bg-surface p-6">
               <h2 className="text-heading text-fg">{title}</h2>
               <div className="flex flex-wrap items-center gap-3">{children}</div>
          </section>
     );
}

/** Sample cards rendered with the real board TaskCard. */
const SAMPLE_TASKS = [
     { id: 's1', title: 'Integracja z Apple Health', priority: 'high', due_date: new Date(Date.now() + 86_400_000).toISOString(), comment_count: 3, collaborators: [{ id: 'u1', name: 'Seb Ślęczka' }, { id: 'u2', name: 'Martin Harmony' }] },
     { id: 's2', title: 'Crash przy zmianie języka na Androidzie', type: 'bug', priority: 'urgent', due_date: new Date(Date.now() - 2 * 86_400_000).toISOString() },
     { id: 's3', title: 'Opis onboardingu w App Store', completed: true, collaborators: [{ id: 'u1', name: 'Seb Ślęczka' }] },
] as unknown as TaskType[];

/**
 * Interactive gallery of every design-system component and state.
 */
export default function ComponentGallery() {
     const [view, setView] = useState<'board' | 'list' | 'calendar'>('board');
     const [dialog, setDialog] = useState<'none' | 'form' | 'confirm'>('none');
     const close = () => setDialog('none');

     return (
          <div className="mx-auto flex max-w-content flex-col gap-6 p-6">
               <header className="flex items-center gap-3">
                    <div className="flex-1">
                         <h1 className="text-title text-fg">Design system</h1>
                         <p className="text-small text-fg-muted">Komponenty z components/ui we wszystkich stanach. Przełącz motyw, żeby sprawdzić oba.</p>
                    </div>
                    <ThemeToggle />
               </header>

               <section className="overflow-hidden rounded-lg border border-border">
                    <div className="flex h-[300px]">
                         <div className="w-[196px] shrink-0 p-3">
                              <NavItem href="#" label="Dziś" leading={<NavIcon name="dashboard" />} count={59} active />
                              <NavItem href="#" label="Leady" leading={<NavIcon name="leads" />} count={3} />
                              <NavItem href="#" label="Czat" leading={<NavIcon name="chat" />} unread />
                              <NavItem href="#" label="Bloomity" leading={<ProjectAvatar title="Bloomity" />} />
                         </div>
                         <div className="flex min-w-0 flex-1 flex-col bg-bg-app">
                              <PageHeader
                                   crumbs={[{ label: 'Projekty' }]}
                                   title="Bloomity"
                                   titleAddon={
                                        <SegmentedControl
                                             aria-label="Widok tablicy"
                                             value={view}
                                             onChange={setView}
                                             options={[
                                                  { value: 'board', label: 'Tablica' },
                                                  { value: 'list', label: 'Lista' },
                                                  { value: 'calendar', label: 'Kalendarz' },
                                             ]}
                                        />
                                   }
                                   actions={<IconButton aria-label="Więcej akcji" icon={<MoreHorizontal />} />}
                                   primaryAction={
                                        <Button variant="primary" leadingIcon={<Plus />}>
                                             Nowe zadanie
                                        </Button>
                                   }
                                   className="static"
                              />
                         </div>
                    </div>
               </section>

               <Section title="TaskCard">
                    <div className="flex w-column flex-col gap-2 rounded-lg border border-border-subtle bg-bg-surface p-2">
                         {SAMPLE_TASKS.map((task, index) => (
                              <Task key={task.id} task={task} taskIndex={index} columnId="c1" onRemoveTask={() => undefined} onOpenTaskDetail={() => undefined} />
                         ))}
                    </div>
               </Section>

               <section aria-label="Lista z arkuszem" className="flex h-80 overflow-hidden rounded-lg border border-border bg-bg-app">
                    <div className="w-80 shrink-0 overflow-y-auto pl-3">
                         <ListGroup title="Oddzwoń" count={2}>
                              <ListRow title="Anna Zielińska" subtitle="Klimatyzacja do 2 pokoi" time="38 min" waiting selected onSelect={() => undefined} />
                              <ListRow title="Kowalczyk Instalacje" subtitle="Strona dla firmy" time="3 h" waiting onSelect={() => undefined} />
                         </ListGroup>
                         <ListGroup title="Zaakceptuj, nokode" count={1}>
                              <ListRow title="Karty pakietów zamiast tabeli cen" subtitle="NW-36" time="15 dni" late onSelect={() => undefined} />
                         </ListGroup>
                    </div>
                    <div className="my-3 mr-3 flex min-w-0 flex-1 rounded-lg bg-bg-surface">
                         <SheetLayout
                              bar={
                                   <>
                                        <Button variant="decision">Akceptuj</Button>
                                        <Button>Odrzuć z powodem</Button>
                                        <Button variant="ghost">Jutro</Button>
                                   </>
                              }
                         >
                              <SheetHeading context="Nowy lead, czeka 38 min">Anna Zielińska</SheetHeading>
                              <p className="text-fg">Wybrany wiersz listy przechodzi w biały arkusz ze szczegółami.</p>
                         </SheetLayout>
                    </div>
               </section>

               <Section title="Widok zadania">
                    <TaskViewSample />
               </Section>

               <Section title="Button">
                    <Button variant="primary" leadingIcon={<Plus />}>
                         Nowe zadanie
                    </Button>
                    <Button variant="decision">Zadzwoń</Button>
                    <Button>Anuluj</Button>
                    <Button variant="soft">Za tydzień</Button>
                    <Button variant="ghost">Filtry</Button>
                    <Button variant="danger" leadingIcon={<Trash2 />}>
                         Usuń
                    </Button>
                    <Button variant="primary" disabled>
                         Zapisz
                    </Button>
                    <Button size="sm">Mały</Button>
                    <IconButton aria-label="Więcej akcji" icon={<MoreHorizontal />} />
                    <IconButton aria-label="Dodaj" size="sm" variant="secondary" icon={<Plus />} />
               </Section>

               <Section title="Input, Select, Textarea">
                    <Field label="Szukaj" htmlFor="ds-search" className="w-72">
                         <Input id="ds-search" placeholder="np. Apple Health" leadingIcon={<Search />} trailing={<Kbd>⌘K</Kbd>} />
                    </Field>
                    <Field label="Tytuł" htmlFor="ds-title" error="Tytuł nie może być pusty." className="w-72">
                         <Input id="ds-title" invalid defaultValue="" />
                    </Field>
                    <Field label="Priorytet" htmlFor="ds-prio" className="w-48">
                         <Select id="ds-prio" defaultValue="medium">
                              <option value="urgent">Pilny</option>
                              <option value="high">Wysoki</option>
                              <option value="medium">Średni</option>
                              <option value="low">Niski</option>
                         </Select>
                    </Field>
                    <Field label="Wyłączone" htmlFor="ds-disabled" className="w-48">
                         <Input id="ds-disabled" disabled defaultValue="Tylko do odczytu" />
                    </Field>
                    <Field label="Opis" htmlFor="ds-desc" help="Markdown jest obsługiwany." className="w-full">
                         <Textarea id="ds-desc" placeholder="Co trzeba zrobić?" />
                    </Field>
               </Section>

               <Section title="Badge, priorytet, klucz, kropki">
                    <Badge>Zadanie</Badge>
                    <Badge tone="info">Story</Badge>
                    <Badge tone="danger">Bug</Badge>
                    <Badge tone="warning" icon={<CalendarClock />}>
                         jutro
                    </Badge>
                    <Badge tone="danger" icon={<CalendarClock />}>
                         po terminie
                    </Badge>
                    <Badge tone="accent">Zrobione</Badge>
                    <Badge tone="outline">Agent · tech</Badge>
                    <TaskKey>BLM-128</TaskKey>
                    <PriorityIcon level="urgent" showLabel />
                    <PriorityIcon level="high" showLabel />
                    <PriorityIcon level="medium" showLabel />
                    <PriorityIcon level="low" showLabel />
                    {(['slate', 'blue', 'violet', 'amber', 'mint', 'rose'] as const).map((color) => (
                         <Dot key={color} color={color} />
                    ))}
               </Section>

               <Section title="Avatar">
                    <Avatar name="Seb Ślęczka" size="sm" />
                    <Avatar name="Martin Harmony" />
                    <Avatar name="Agent tech" kind="agent" size="lg" />
                    <AvatarEmpty />
                    <AvatarStack
                         people={[
                              { id: '1', name: 'Seb Ślęczka' },
                              { id: '2', name: 'Martin Harmony' },
                              { id: '3', name: 'Agent', kind: 'agent' },
                              { id: '4', name: 'Paweł Z' },
                              { id: '5', name: 'Anna K' },
                         ]}
                    />
               </Section>

               <Section title="SegmentedControl">
                    <SegmentedControl
                         aria-label="Widok"
                         value={view}
                         onChange={setView}
                         options={[
                              { value: 'board', label: 'Tablica' },
                              { value: 'list', label: 'Lista' },
                              { value: 'calendar', label: 'Kalendarz' },
                         ]}
                    />
               </Section>

               <Section title="Stat">
                    <Stat label="Na dziś" value="7" />
                    <Stat label="Po terminie" value="2" delta="−3 od wczoraj" trend="good" />
                    <Stat label="Do akceptacji" value="4" delta="+2 od wczoraj" trend="bad" />
               </Section>

               <Section title="Dialog">
                    <Button onClick={() => setDialog('form')}>Otwórz formularz</Button>
                    <Button variant="danger" onClick={() => setDialog('confirm')}>
                         Usuń zadanie
                    </Button>
               </Section>

               <section className="rounded-lg border border-border bg-bg-surface">
                    <EmptyState
                         icon={<Inbox />}
                         title="Nic na dziś"
                         description="Zadania z terminem na dziś pojawią się tutaj."
                         action={
                              <Button variant="secondary" size="sm" leadingIcon={<MessageSquare />}>
                                   Otwórz skrzynkę
                              </Button>
                         }
                    />
               </section>

               <Dialog
                    open={dialog === 'form'}
                    onClose={close}
                    title="Nowe zadanie"
                    footer={
                         <>
                              <Button onClick={close}>Anuluj</Button>
                              <Button variant="primary" onClick={close}>
                                   Utwórz zadanie
                              </Button>
                         </>
                    }
               >
                    <Field label="Tytuł" htmlFor="ds-dialog-title">
                         <Input id="ds-dialog-title" placeholder="np. Integracja z Apple Health" autoFocus />
                    </Field>
               </Dialog>

               <Dialog
                    open={dialog === 'confirm'}
                    onClose={close}
                    size="confirm"
                    title="Usunąć zadanie BLM-128?"
                    description="Zadanie i jego komentarze znikną z tablicy."
                    footer={
                         <>
                              <Button onClick={close}>Anuluj</Button>
                              <Button variant="danger-solid" onClick={close}>
                                   Usuń zadanie
                              </Button>
                         </>
                    }
               />
          </div>
     );
}

const SAMPLE_COLUMNS = [
     { id: 'k1', boardId: 'b1', title: 'Kolejka', order: 0, tasks: [] },
     { id: 'k2', boardId: 'b1', title: 'W toku', order: 1, tasks: [] },
     { id: 'k3', boardId: 'b1', title: 'Do akceptacji', order: 2, tasks: [] },
     { id: 'k4', boardId: 'b1', title: 'Gotowe', order: 3, tasks: [] },
] satisfies Column[];

const SAMPLE_PEOPLE = [
     { id: 'u1', name: 'Seb Ślęczka', email: 'seb@example.com' },
     { id: 'u2', name: 'Marta Nowak', email: 'marta@example.com' },
];

/**
 * Static task view (header, left column, properties panel) with local state, for the gallery.
 *
 * @returns The task view sample without data fetching.
 */
function TaskViewSample() {
     const [columnId, setColumnId] = useState('k2');
     const [criteria, setCriteria] = useState<string | null>('- [x] Tokeny i fonty w globals.css\n- [x] Biblioteka components/ui\n- [ ] Widok zadania w obu motywach\nBuild i lint przechodzą');
     const [brief, setBrief] = useState<AgentBrief>({
          agent_autonomy: 'approval',
          agent_track: 'tech',
          agent_goal: 'Zero klas slate/gray w TSX, 3 widoki zgodne z makietą',
          agent_context: 'sevastijan/nokan, src/components/ui, handoff design systemu',
          estimate_hours: 6,
          agent_output_url: 'https://github.com/sevastijan/nokan/pulls',
     });
     const [done, setDone] = useState(false);
     return (
          <div className="overflow-hidden rounded-lg border border-border bg-bg-surface shadow-overlay">
               <TaskHeader
                    isNewTask={false}
                    taskId="a1b2c3d4e5f6"
                    boardId="b1"
                    boardTitle="Nokan Growth"
                    title="Wdrożyć widok zadania"
                    saveState="saved"
                    onCopyLink={() => undefined}
                    onClose={() => undefined}
                    onDelete={() => undefined}
                    taskType="task"
                    onTypeChange={() => undefined}
               />
               <div className="flex flex-col md:flex-row">
                    <div className="flex min-w-0 flex-1 flex-col gap-6 px-8 py-6">
                         <p className="text-title font-semibold text-fg">Wdrożyć widok zadania</p>
                         <section className="flex flex-col gap-2">
                              <h3 className="text-small font-medium text-fg-muted">Opis</h3>
                              <p className="text-body text-fg-muted">Lewa kolumna: tytuł, opis, kryteria ukończenia, aktywność. Prawy panel: właściwości i zlecenie dla agenta.</p>
                         </section>
                         <CompletionCriteria value={criteria} onChange={setCriteria} />
                    </div>
                    <TaskMetadataSidebar
                         task={{ creator: SAMPLE_PEOPLE[0], created_at: '2026-12-01T09:00:00Z', end_date: '2026-12-04', type: 'task' }}
                         columns={SAMPLE_COLUMNS}
                         localColumnId={columnId}
                         onColumnChange={setColumnId}
                         onRecurringModalOpen={() => undefined}
                         availableUsers={SAMPLE_PEOPLE}
                         formAssignees={[SAMPLE_PEOPLE[1]]}
                         onAssigneesChange={() => undefined}
                         startDate="2026-12-01"
                         endDate="2026-12-04"
                         onDateChange={() => undefined}
                         completed={done}
                         onCompletionToggle={setDone}
                    >
                         <AgentBriefSection brief={brief} onChange={(changes) => setBrief((b) => ({ ...b, ...changes }))} />
                    </TaskMetadataSidebar>
               </div>
          </div>
     );
}
