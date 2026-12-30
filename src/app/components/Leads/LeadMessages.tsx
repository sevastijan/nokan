'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { errorText } from '@/app/components/Outreach/shared';
import { useGetLeadMessagesQuery, useResendLeadMessageMutation } from '@/app/store/leadAutomationApi';
import type { LeadMessage } from '@/app/types/leadAutomationTypes';
import { Button } from '@/components/ui';
import { leadMessageState } from '@/lib/leadMessages';
import { cn } from '@/lib/utils';

const CHANNEL_LABEL: Record<LeadMessage['channel'], string> = { mail: 'E-mail', sms: 'SMS' };

/** Automatic e-mail and SMS of a lead: whether they went out, arrived and were opened. Hidden for leads outside any funnel. */
export function LeadMessages({ dealId }: { dealId: string }) {
     const { data: messages = [] } = useGetLeadMessagesQuery(dealId, { pollingInterval: 30_000 });
     if (!messages.length) return null;
     return (
          <section aria-label="Wiadomości automatyczne" className="flex flex-col gap-1">
               <h3 className="text-heading text-fg">Wiadomości</h3>
               <ul className="flex flex-col">
                    {messages.map((message) => (
                         <MessageRow key={message.id} message={message} />
                    ))}
               </ul>
          </section>
     );
}

/** One message with its status, its text on demand and a way to send it again. */
function MessageRow({ message }: { message: LeadMessage }) {
     const [open, setOpen] = useState(false);
     const [resend, { isLoading }] = useResendLeadMessageMutation();
     const state = leadMessageState(message);
     const canResend = message.status === 'failed' || message.status === 'skipped';

     const sendAgain = async () => {
          try {
               await resend(message.id).unwrap();
               toast.success('Wyślemy jeszcze raz w ciągu minuty');
          } catch (err) {
               toast.error(errorText(err, 'Nie udało się zaplanować wysyłki'));
          }
     };

     return (
          <li className="flex flex-col gap-2 border-b border-border py-3 last:border-b-0">
               <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                    <span className="w-[60px] shrink-0 text-fg-muted">{CHANNEL_LABEL[message.channel]}</span>
                    <div className="min-w-0 flex-1 basis-[180px]">
                         <p className={cn('font-[650]', state.tone === 'bad' ? 'text-danger' : 'text-fg')}>{state.label}</p>
                         {state.detail && <p className="break-words text-fg-muted">{state.detail}</p>}
                    </div>
                    <div className="flex gap-2">
                         {message.body && (
                              <Button variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>
                                   {open ? 'Ukryj treść' : 'Pokaż treść'}
                              </Button>
                         )}
                         {canResend && (
                              <Button variant="secondary" disabled={isLoading} onClick={sendAgain}>
                                   Wyślij ponownie
                              </Button>
                         )}
                    </div>
               </div>
               {open && (
                    <div className="rounded-xl bg-bg-hover px-4 py-3 text-small break-words whitespace-pre-line text-fg">
                         <p className="pb-2 text-fg-muted">
                              Do: {message.recipient}
                              {message.subject && `\nTemat: ${message.subject}`}
                         </p>
                         {message.body}
                    </div>
               )}
          </li>
     );
}
