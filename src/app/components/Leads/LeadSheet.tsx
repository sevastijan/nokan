'use client';

import { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { useGetCrmActivitiesQuery } from '@/app/store/apiSlice';
import type { useLeadActions } from '@/app/hooks/useLeadActions';
import type { CrmActivity, CrmDeal } from '@/app/types/crmTypes';
import { RailSection, SheetHeading, SheetLayout } from '@/components/layout';
import { Button } from '@/components/ui';
import { formatRelativeDate } from '@/lib/format-date';
import { OPEN_STAGES, dealPerson, describeNextStep, formatDealValue, isFreshLead, isLeadDue, isOpenDeal, moveOptions } from '@/lib/leads';
import { cn } from '@/lib/utils';
import { LeadMessages } from './LeadMessages';
import { LeadContactButtons, LeadOutcome, leadContext, leadFacts } from './LeadParts';

/** What a history entry was, when it has no subject of its own. */
const ACTIVITY_LABEL: Record<string, string> = { call: 'Rozmowa', email: 'E-mail', meeting: 'Spotkanie', note: 'Notatka' };

/**
 * @param activity - History entry.
 * @returns The entry in one text.
 */
function activityText(activity: CrmActivity): string {
     const head = activity.subject || (activity.body ? '' : (ACTIVITY_LABEL[activity.type] ?? ''));
     return [head, activity.body].filter(Boolean).join(': ');
}

/** Props of {@link LeadSheet}. */
export interface LeadSheetProps {
     deal: CrmDeal;
     actions: ReturnType<typeof useLeadActions>;
     onLost: (deal: CrmDeal) => void;
}

/** Everything about one lead: contact, automatic messages, next step, stage and history. */
export function LeadSheet({ deal, actions, onLost }: LeadSheetProps) {
     const { data: history = [] } = useGetCrmActivitiesQuery({ dealId: deal.id });
     const [note, setNote] = useState('');
     const [step, setStep] = useState('');
     const open = isOpenDeal(deal);
     const missing = open && !deal.next_step_at;
     const stageIndex = OPEN_STAGES.findIndex((s) => s.id === deal.stage);

     const saveNote = async (event: React.FormEvent) => {
          event.preventDefault();
          const text = note.trim();
          if (!text) return;
          try {
               await actions.addNote(deal, text);
               setNote('');
          } catch {
               toast.error('Nie zapisano notatki. Spróbuj jeszcze raz.');
          }
     };

     const rail = (
          <>
               <RailSection title="Kontakt">
                    <dl className="flex flex-col gap-2.5">
                         {leadFacts(deal).map((fact) => (
                              <div key={fact.label}>
                                   <dt className="text-fg-muted">{fact.label}</dt>
                                   <dd className="break-words text-fg">{fact.value}</dd>
                              </div>
                         ))}
                    </dl>
               </RailSection>
               <RailSection title="Wartość">
                    <p className={cn('tabular-nums', formatDealValue(deal) ? 'text-[22px] leading-7 font-semibold text-fg' : 'text-fg-muted')}>{formatDealValue(deal) || 'Nie podano'}</p>
               </RailSection>
               <Link href={`/crm/deals/${deal.id}`} className="text-fg-muted underline underline-offset-[3px] hover:text-fg">
                    Pełne dane i edycja
               </Link>
               <section className="mt-auto flex flex-col gap-2">
                    {open ? (
                         <>
                              <Button variant="secondary" className="h-10" onClick={() => actions.setStage(deal, 'won')}>
                                   Wygrana
                              </Button>
                              <Button variant="ghost" className="h-10" onClick={() => onLost(deal)}>
                                   Przegrana z powodem
                              </Button>
                         </>
                    ) : (
                         <>
                              <p className="text-fg-muted">{deal.stage === 'won' ? 'Wygrana' : 'Przegrana'}</p>
                              <Button variant="secondary" className="h-10" onClick={() => actions.setStage(deal, 'qualification')}>
                                   Otwórz ponownie
                              </Button>
                         </>
                    )}
               </section>
          </>
     );

     return (
          <SheetLayout rail={rail}>
               <SheetHeading context={deal.title === dealPerson(deal) ? leadContext(deal) : deal.title}>{dealPerson(deal)}</SheetHeading>
               <LeadContactButtons deal={deal} />
               <LeadMessages dealId={deal.id} />
               {open && (isLeadDue(deal) || isFreshLead(deal)) && <LeadOutcome onLog={(outcome, next, text) => actions.log(deal, outcome, next, text)} />}
               {open && (
                    <section aria-label="Następny krok" className="flex flex-col gap-3 rounded-xl bg-bg-hover px-[18px] py-4">
                         <div>
                              <h3 className="text-heading text-fg">Następny krok</h3>
                              <p className={cn('text-[15px] leading-[22px]', missing ? 'text-warning' : 'text-fg')}>{describeNextStep(deal)}</p>
                         </div>
                         <input
                              value={step}
                              onChange={(e) => setStep(e.target.value)}
                              aria-label="Co zrobić"
                              placeholder="Co zrobić, np. zapytać o decyzję"
                              className="h-10 rounded-full border border-border-control bg-bg-surface px-4 text-fg placeholder:text-fg-muted focus:border-fg focus:outline-none max-md:h-11"
                         />
                         <div className="flex flex-wrap gap-2">
                              {moveOptions().map((option) => (
                                   <Button
                                        key={option.label}
                                        variant="secondary"
                                        className="bg-bg-surface"
                                        onClick={() => {
                                             actions.planStep(deal, option, step);
                                             setStep('');
                                        }}
                                   >
                                        {option.label}
                                   </Button>
                              ))}
                         </div>
                    </section>
               )}
               {open && (
                    <section className="flex flex-col gap-2.5">
                         <h3 className="text-heading text-fg">Etap</h3>
                         <div role="group" aria-label="Etap" className="grid grid-cols-2 gap-1 md:grid-cols-4">
                              {OPEN_STAGES.map((stage, i) => (
                                   <button
                                        key={stage.id}
                                        type="button"
                                        aria-pressed={i === stageIndex}
                                        onClick={() => actions.setStage(deal, stage.id)}
                                        className={cn('h-11 cursor-pointer rounded-lg font-medium', i === stageIndex ? 'bg-fg text-bg-surface' : i < stageIndex ? 'bg-bg-active text-fg' : 'bg-bg-hover text-fg hover:bg-bg-active')}
                                   >
                                        {stage.label}
                                   </button>
                              ))}
                         </div>
                    </section>
               )}
               <section className="flex flex-col gap-3">
                    <h3 className="text-heading text-fg">Historia</h3>
                    <form onSubmit={saveNote} className="flex gap-2">
                         <input
                              value={note}
                              onChange={(e) => setNote(e.target.value)}
                              aria-label="Dopisz notatkę"
                              placeholder="Dopisz notatkę po rozmowie"
                              className="h-11 min-w-0 flex-1 rounded-full border border-border-control bg-transparent px-4 text-fg placeholder:text-fg-muted focus:border-fg focus:outline-none"
                         />
                         {note.trim() && (
                              <Button type="submit" variant="primary" className="h-11">
                                   Zapisz
                              </Button>
                         )}
                    </form>
                    <ul className="flex flex-col gap-3">
                         {history.map((activity) => (
                              <li key={activity.id} className="grid grid-cols-[92px_1fr] gap-3">
                                   <span className="text-fg-muted">{formatRelativeDate(activity.date)}</span>
                                   <span className="break-words whitespace-pre-line text-fg">{activityText(activity)}</span>
                              </li>
                         ))}
                         {deal.created_at && (
                              <li className="grid grid-cols-[92px_1fr] gap-3">
                                   <span className="text-fg-muted">{formatRelativeDate(deal.created_at)}</span>
                                   <span className="break-words whitespace-pre-line text-fg">{deal.notes ? `Zapytanie: ${deal.notes}` : 'Dodany do Nokana'}</span>
                              </li>
                         )}
                    </ul>
               </section>
          </SheetLayout>
     );
}
