'use client';

import { useState, type ReactNode } from 'react';
import { Calendar, CalendarClock, Hash, Inbox, LayoutDashboard, MessageSquare, MoreHorizontal, Plus, Search, Trash2 } from 'lucide-react';
import Task from '@/app/components/Task';
import type { Task as TaskType } from '@/app/types/globalTypes';
import { NavGroupLabel, NavItem, PageHeader, ProjectAvatar } from '@/components/layout';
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
                         <div className="w-sidebar shrink-0 border-r border-border-subtle bg-bg-surface p-2">
                              <NavItem href="#" label="Pulpit" icon={LayoutDashboard} active />
                              <NavItem href="#" label="Zgłoszenia" icon={Inbox} count={3} />
                              <NavItem href="#" label="Kalendarz" icon={Calendar} />
                              <NavGroupLabel>Projekty</NavGroupLabel>
                              <NavItem href="#" label="Bloomity" leading={<ProjectAvatar title="Bloomity" />} />
                              <NavItem href="#" label="Costera" leading={<ProjectAvatar title="Costera" />} />
                              <NavGroupLabel>Kanały</NavGroupLabel>
                              <NavItem label="ogólny" icon={Hash} unread />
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

               <Section title="Button">
                    <Button variant="primary" leadingIcon={<Plus />}>
                         Nowe zadanie
                    </Button>
                    <Button>Anuluj</Button>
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
