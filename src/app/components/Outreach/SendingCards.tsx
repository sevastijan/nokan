import Link from 'next/link';
import type { ReactNode } from 'react';
import { AlertTriangle, Check, CircleDashed, OctagonAlert } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui';
import { cn } from '@/lib/utils';
import type { OutreachSendPlan, OutreachSequenceStatus } from '@/app/types/outreachTypes';
import { checklistSummary, openCount, planHeadline, planRows, plural, type ChecklistItem, type ChecklistState } from './sendChecklist';

/** Most days listed on the plan card; the rest is summed up in one line. */
const MAX_PLAN_ROWS = 30;

/** Icon and colour of each checklist state. */
const STATE_ICON: Record<ChecklistState, { icon: typeof Check; className: string; label: string }> = {
     ok: { icon: Check, className: 'text-accent', label: 'gotowe' },
     warning: { icon: AlertTriangle, className: 'text-warning', label: 'do sprawdzenia' },
     todo: { icon: CircleDashed, className: 'text-fg-subtle', label: 'do zrobienia' },
     blocker: { icon: OctagonAlert, className: 'text-danger', label: 'blokuje start' },
};

/**
 * Card of the sending tab: a heading row and content.
 *
 * @param props.title - Heading.
 * @param props.note - Optional text on the right of the heading.
 * @param props.children - Content.
 */
export function SendingCard({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
     return (
          <section className="rounded-lg border border-border bg-bg-raised">
               <div className="flex items-center gap-2 border-b border-border px-4 py-3">
                    <h2 className="min-w-0 flex-1 text-body font-medium text-fg">{title}</h2>
                    {note}
               </div>
               {children}
          </section>
     );
}

/**
 * "Zanim ruszy": what to check before the start. Every open row has a button
 * that leads to the fix.
 *
 * @param props.items - Rows from `buildChecklist`.
 * @param props.editable - Whether the caller may send the test (sender or admin).
 * @param props.testing - Whether the test is being sent.
 * @param props.onSendTest - Sends the campaign's test mail to the caller.
 * @param props.onDkimHelp - Opens the DKIM instructions of a domain.
 */
export function ChecklistCard({ items, editable, testing, onSendTest, onDkimHelp }: { items: ChecklistItem[]; editable: boolean; testing: boolean; onSendTest: () => void; onDkimHelp: (domain: string) => void }) {
     const open = openCount(items);
     return (
          <SendingCard title="Zanim ruszy" note={<p className={cn('text-small font-medium', open > 0 ? 'text-warning' : 'text-accent')}>{checklistSummary(items)}</p>}>
               <ul className="divide-y divide-border-subtle">
                    {items.map((item) => {
                         const state = STATE_ICON[item.state];
                         const Icon = state.icon;
                         const action = item.action;
                         return (
                              <li key={item.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                                   <span role="img" aria-label={state.label} className={cn('inline-flex shrink-0', state.className)}>
                                        <Icon aria-hidden className="size-[18px]" strokeWidth={1.75} />
                                   </span>
                                   <div className="min-w-0 flex-1 basis-48">
                                        <p className="text-body font-medium text-fg">{item.title}</p>
                                        <p className="text-small text-fg-muted">{item.detail}</p>
                                   </div>
                                   {action?.kind === 'goto' && (
                                        <Link href={action.href} className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }))}>
                                             {action.label}
                                        </Link>
                                   )}
                                   {action?.kind === 'dkim' && (
                                        <Button size="sm" onClick={() => onDkimHelp(action.domain)}>
                                             {action.label}
                                        </Button>
                                   )}
                                   {action?.kind === 'test' && editable && (
                                        <Button size="sm" disabled={testing} onClick={onSendTest}>
                                             {action.label}
                                        </Button>
                                   )}
                              </li>
                         );
                    })}
               </ul>
          </SendingCard>
     );
}

/**
 * "Kiedy wyjdą maile": mails per day and the date of the last one. A forecast,
 * not a promise: it assumes that nobody answers.
 *
 * @param props.plan - Forecast from the server.
 * @param props.timezone - Zone of the plan's dates.
 * @param props.status - Campaign status (a draft shows its start).
 */
export function SendPlanCard({ plan, timezone, status }: { plan: OutreachSendPlan; timezone: string; status: OutreachSequenceStatus }) {
     const headline = planHeadline(plan, timezone, status === 'draft');
     const rows = planRows(plan);
     const shown = rows.slice(0, MAX_PLAN_ROWS);
     const hidden = rows.slice(MAX_PLAN_ROWS);
     const hiddenMails = hidden.reduce((sum, r) => sum + r.count, 0);
     return (
          <SendingCard title="Kiedy wyjdą maile">
               <div className="flex flex-col gap-4 p-4">
                    {headline ? (
                         <p className="text-body text-fg-muted">{headline}</p>
                    ) : (
                         <p className="text-body text-fg-muted">{plan.complete ? 'Dodaj odbiorców, żeby zobaczyć, kiedy wyjdą maile.' : 'Żadna skrzynka z puli nie może teraz wysyłać, więc nie da się policzyć dni.'}</p>
                    )}
                    {shown.length > 0 && (
                         <ul className="flex flex-col gap-1">
                              {shown.map((row) => (
                                   <li key={row.date} className={cn('flex min-h-7 items-center gap-3 text-small tabular-nums', row.holiday ? 'text-fg-subtle' : 'text-fg')}>
                                        <span className="w-[72px] shrink-0 whitespace-nowrap">{row.label}</span>
                                        {row.holiday ? (
                                             <span className="flex-1">święto, nic nie wychodzi</span>
                                        ) : (
                                             <>
                                                  <span aria-hidden className="h-2 flex-1 rounded bg-bg-hover">
                                                       <span className="block h-2 rounded bg-accent" style={{ width: `${row.percent}%` }} />
                                                  </span>
                                                  <span className="w-8 text-right">{row.count}</span>
                                             </>
                                        )}
                                   </li>
                              ))}
                         </ul>
                    )}
                    {hidden.length > 0 && (
                         <p className="text-small text-fg-muted">
                              I jeszcze {hidden.length} {plural(hidden.length, 'dzień', 'dni', 'dni')}: {hiddenMails} {plural(hiddenMails, 'mail', 'maile', 'maili')}.
                         </p>
                    )}
                    {headline && !plan.complete && <p className="text-small text-warning">Plan sięga dalej niż rok, widać tylko jego początek.</p>}
                    <p className="border-t border-border-subtle pt-3 text-small text-fg-muted">
                         To przewidywanie: liczy limit skrzynek, godziny wysyłki i dni wolne, zakłada, że nikt nie odpisze, i nie widzi innych kampanii na tych samych skrzynkach. Wysyłkę wstrzymasz w każdej chwili. Kto odpisze, nie dostanie kolejnych maili.
                    </p>
               </div>
          </SendingCard>
     );
}
