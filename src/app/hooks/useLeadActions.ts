'use client';

import { useCallback } from 'react';
import { toast } from 'sonner';
import { useCreateCrmActivityMutation, useLogCrmContactMutation, useUndoCrmContactMutation, useUpdateCrmDealMutation } from '@/app/store/apiSlice';
import type { ContactOutcome, CrmDeal, CrmDealStage } from '@/app/types/crmTypes';
import { OPEN_STAGES, dealPerson, type NextStepOption } from '@/lib/leads';

/** Options of {@link useLeadActions}. */
export interface LeadActionOptions {
     /** Called right away when a contact outcome is recorded, before the server answers. */
     onLogged?: (deal: CrmDeal) => void;
     /** Called when an outcome was taken back or could not be saved. */
     onRestored?: (deal: CrmDeal) => void;
}

/**
 * Actions on a lead. Each one is saved at once and can be taken back from the toast.
 *
 * @param options - {@link LeadActionOptions}.
 * @returns Action functions.
 */
export function useLeadActions({ onLogged, onRestored }: LeadActionOptions = {}) {
     const [logContact] = useLogCrmContactMutation();
     const [undoContact] = useUndoCrmContactMutation();
     const [updateDeal] = useUpdateCrmDealMutation();
     const [addActivity] = useCreateCrmActivityMutation();

     /** Records how a call ended and plans the next step (or closes the lead). */
     const log = useCallback(
          async (deal: CrmDeal, outcome: ContactOutcome, next?: NextStepOption, note?: string) => {
               onLogged?.(deal);
               try {
                    const result = await logContact({ dealId: deal.id, outcome, nextStepAt: next?.at.toISOString(), note }).unwrap();
                    const person = dealPerson(deal);
                    toast(outcome === 'not_for_us' ? `${person}: zamknięte jako przegrane.` : `${person} wróci: ${next?.label.toLowerCase()}.`, {
                         action: {
                              label: 'Cofnij',
                              onClick: async () => {
                                   await undoContact({ dealId: deal.id, activityId: result.activityId, previous: result.previous }).unwrap().catch(() => toast.error('Nie udało się cofnąć'));
                                   onRestored?.(deal);
                              },
                         },
                    });
               } catch {
                    toast.error('Nie zapisano wyniku. Spróbuj jeszcze raz.');
                    onRestored?.(deal);
               }
          },
          [logContact, undoContact, onLogged, onRestored],
     );

     /** Saves chosen fields and offers to put the previous values back. */
     const change = useCallback(
          async (deal: CrmDeal, data: Partial<CrmDeal>, message: string) => {
               const previous: Partial<CrmDeal> = { stage: deal.stage, next_step: deal.next_step ?? null, next_step_at: deal.next_step_at ?? null };
               try {
                    await updateDeal({ id: deal.id, data }).unwrap();
                    toast(message, { action: { label: 'Cofnij', onClick: () => updateDeal({ id: deal.id, data: previous }).unwrap().catch(() => toast.error('Nie udało się cofnąć')) } });
               } catch {
                    toast.error('Nie zapisano zmiany. Spróbuj jeszcze raz.');
               }
          },
          [updateDeal],
     );

     const setStage = useCallback(
          (deal: CrmDeal, stage: CrmDealStage) => {
               if (deal.stage === stage) return;
               const label = OPEN_STAGES.find((s) => s.id === stage)?.label ?? (stage === 'won' ? 'Wygrana' : 'Przegrana');
               return change(deal, { stage }, `${dealPerson(deal)}: ${label}.`);
          },
          [change],
     );

     const planStep = useCallback((deal: CrmDeal, next: NextStepOption, step?: string) => change(deal, { next_step: step?.trim() || deal.next_step || 'Zadzwonić', next_step_at: next.at.toISOString() }, `${dealPerson(deal)} wróci: ${next.label.toLowerCase()}.`), [change]);

     /** Adds a note to the history. */
     const addNote = useCallback(
          async (deal: CrmDeal, body: string) => {
               await addActivity({ company_id: deal.company_id, deal_id: deal.id, contact_id: deal.contact_id ?? null, type: 'note', subject: null, body, date: new Date().toISOString() }).unwrap();
          },
          [addActivity],
     );

     return { log, setStage, planStep, addNote };
}
