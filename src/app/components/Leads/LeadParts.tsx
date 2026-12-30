'use client';

import { useState } from 'react';
import type { ContactOutcome, CrmDeal } from '@/app/types/crmTypes';
import { Button } from '@/components/ui';
import { buttonVariants } from '@/components/ui/button';
import { dealPerson, formatWait, isFreshLead, leadReach, outcomeOptions, type NextStepOption } from '@/lib/leads';
import { cn } from '@/lib/utils';

/**
 * @param deal - Lead.
 * @returns One line above the name: what it is about and how long it waits.
 */
export function leadContext(deal: CrmDeal): string {
     if (isFreshLead(deal) && deal.created_at) return `Nowy lead, czeka ${formatWait(deal.created_at)}`;
     return deal.next_step ? `Następny krok: ${deal.next_step}` : 'Lead';
}

/** Call and e-mail buttons of a lead; says so when there is nothing to call. */
export function LeadContactButtons({ deal }: { deal: CrmDeal }) {
     const reach = leadReach(deal);
     if (!reach.telHref && !reach.mailHref) return <p className="text-fg-muted">Brak telefonu i e-maila. Uzupełnij je w danych leada.</p>;
     return (
          <div className="flex flex-wrap gap-2.5 max-md:flex-col">
               {reach.telHref && (
                    <a href={reach.telHref} className={cn(buttonVariants({ variant: 'decision', size: 'lg' }), 'tabular-nums md:text-[16px]')}>
                         <span>Zadzwoń</span>
                         <span>{reach.phone}</span>
                    </a>
               )}
               {reach.mailHref && (
                    <a href={reach.mailHref} className={buttonVariants({ variant: reach.telHref ? 'secondary' : 'decision', size: 'lg' })}>
                         Napisz e-mail
                    </a>
               )}
          </div>
     );
}

/** Outcomes in the order they are offered. */
const OUTCOMES: ReadonlyArray<{ id: ContactOutcome; label: string }> = [
     { id: 'talked', label: 'Rozmawialiśmy' },
     { id: 'no_answer', label: 'Nie odbiera' },
     { id: 'not_for_us', label: 'Nie dla nas' },
];

/** Props of {@link LeadOutcome}. */
export interface LeadOutcomeProps {
     onLog: (outcome: ContactOutcome, next?: NextStepOption, note?: string) => void;
}

/** "Jak poszło?": the result of a call and, in the next tap, when to come back. */
export function LeadOutcome({ onLog }: LeadOutcomeProps) {
     const [outcome, setOutcome] = useState<ContactOutcome | null>(null);
     const [note, setNote] = useState('');
     const finish = (result: ContactOutcome, next?: NextStepOption) => onLog(result, next, note.trim() || undefined);

     return (
          <section aria-label="Jak poszło?" className="flex flex-col gap-3">
               <h3 className="text-heading text-fg">Jak poszło?</h3>
               <div className="flex flex-wrap gap-2">
                    {OUTCOMES.map((o) => (
                         <button
                              key={o.id}
                              type="button"
                              aria-pressed={outcome === o.id}
                              onClick={() => setOutcome(o.id)}
                              className={cn('h-11 cursor-pointer rounded-full border px-[18px] font-medium', outcome === o.id ? 'border-fg bg-fg text-bg-surface' : 'border-border text-fg hover:bg-bg-hover')}
                         >
                              {o.label}
                         </button>
                    ))}
               </div>
               {outcome && (
                    <div className="flex flex-col gap-2.5 pt-2">
                         <h3 className="text-heading text-fg">{outcome === 'talked' ? 'Kiedy następny krok?' : outcome === 'no_answer' ? 'Kiedy spróbować znowu?' : 'Dlaczego nie?'}</h3>
                         {outcome !== 'no_answer' && (
                              <input
                                   value={note}
                                   onChange={(e) => setNote(e.target.value)}
                                   aria-label={outcome === 'talked' ? 'Notatka z rozmowy' : 'Powód'}
                                   placeholder={outcome === 'talked' ? 'Notatka z rozmowy, jeśli jest co zapisać' : 'Powód, np. za daleko'}
                                   className="h-11 rounded-full border border-border-control bg-transparent px-4 text-fg placeholder:text-fg-muted focus:border-fg focus:outline-none"
                              />
                         )}
                         <div className="flex flex-wrap gap-2">
                              {outcomeOptions(outcome).map((option) => (
                                   <Button key={option.label} variant="soft" className="h-11 px-[18px]" onClick={() => finish(outcome, option)}>
                                        {option.label}
                                   </Button>
                              ))}
                              {outcome === 'not_for_us' && (
                                   <Button variant="primary" className="h-11 px-[18px]" onClick={() => finish(outcome)}>
                                        Zamknij leada
                                   </Button>
                              )}
                         </div>
                    </div>
               )}
          </section>
     );
}

/** Contact data of a lead as label and value pairs. */
export function leadFacts(deal: CrmDeal): Array<{ label: string; value: string }> {
     const reach = leadReach(deal);
     return [
          { label: 'Firma', value: deal.company?.name === dealPerson(deal) ? '' : (deal.company?.name ?? '') },
          { label: 'Skąd', value: deal.source ?? '' },
          { label: 'Adres', value: deal.company?.address ?? '' },
          { label: 'Telefon', value: reach.phone ?? '' },
          { label: 'E-mail', value: reach.email ?? '' },
     ].filter((fact) => fact.value);
}
