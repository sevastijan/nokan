'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { skipToken } from '@reduxjs/toolkit/query';
import { Ban, Check, ChevronLeft, CornerUpLeft, ExternalLink, Inbox, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Badge, Button, Dialog, EmptyState, Select, buttonVariants } from '@/components/ui';
import { cn } from '@/lib/utils';
import { useCreateOutreachSequenceMutation, useGetOutreachRepliesQuery, useGetOutreachReplyQuery, useHandleOutreachReplyMutation } from '@/app/store/outreachApi';
import type { OutreachReplyItem, OutreachReplyList, OutreachReplyMessage, OutreachReplyOutcome, OutreachReplyThread, OutreachRole } from '@/app/types/outreachTypes';
import Loader from '@/app/components/Loader';
import { OFFER_DRAFT_NAME, OUTCOME_VIEW, REPLY_FILTERS, consentHint, consentPlan, formatSentAt, gmailLink, nextWaiting, parseReplyFilter, repliesHref, splitQuoted, type ReplyFilter } from './repliesView';
import { formatWhen } from './resultsView';
import { SEQUENCE_STATUS, can, errorText } from './shared';

/** Props of {@link RepliesListView}. */
export interface RepliesListViewProps {
     workspaceId: string;
     /** Conversations of the open list, newest first. */
     items: OutreachReplyItem[];
     counts: OutreachReplyList['counts'];
     filter: ReplyFilter;
     /** Conversation open on the right; null when none. */
     selectedId: string | null;
     now: Date;
     /** Zone of the shown times; the browser's when left out. */
     timeZone?: string;
}

/**
 * Left column of the tab: the two lists with their sizes and one row per
 * company that answered. Rows and filters are links, so the open list and the
 * open conversation are part of the address.
 *
 * @param props - See {@link RepliesListViewProps}.
 */
export function RepliesListView({ workspaceId, items, counts, filter, selectedId, now, timeZone }: RepliesListViewProps): ReactNode {
     return (
          <div className="flex min-w-0 flex-col">
               <div role="group" aria-label="Filtr odpowiedzi" className="flex gap-0.5 border-b border-border px-4 py-3">
                    {REPLY_FILTERS.map((f) => (
                         <Link
                              key={f.id}
                              href={repliesHref(workspaceId, { filter: f.id })}
                              aria-current={filter === f.id ? 'true' : undefined}
                              className={cn(
                                   'inline-flex h-control-sm items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-small font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent',
                                   filter === f.id ? 'bg-bg-active text-fg' : 'text-fg-muted hover:bg-bg-hover hover:text-fg',
                              )}
                         >
                              {f.label}
                              <span className="tabular-nums text-fg-muted">{counts[f.id]}</span>
                         </Link>
                    ))}
               </div>
               {items.length === 0 ? (
                    <p className="px-4 py-6 text-small text-fg-muted">{counts.all === 0 ? 'Nikt jeszcze nie odpisał. Odpowiedzi na kampanie pojawią się tutaj.' : 'Wszystko obsłużone. Nowe odpowiedzi pojawią się tutaj.'}</p>
               ) : (
                    <ul>
                         {items.map((item) => {
                              const current = item.id === selectedId;
                              return (
                                   <li key={item.id} className="border-b border-border-subtle">
                                        <Link
                                             href={repliesHref(workspaceId, { filter, reply: item.id })}
                                             aria-current={current ? 'page' : undefined}
                                             className={cn(
                                                  'flex flex-col gap-1 px-4 py-3 text-small transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent',
                                                  current ? 'bg-bg-active' : 'hover:bg-bg-hover',
                                             )}
                                        >
                                             <span className="flex items-baseline gap-2">
                                                  <span className="min-w-0 flex-1 truncate text-body font-medium text-fg">{item.company}</span>
                                                  <span className="shrink-0 text-caption text-fg-muted">{formatWhen(item.received_at, now, timeZone)}</span>
                                             </span>
                                             <span className="flex items-center gap-2">
                                                  <span className="min-w-0 flex-1 truncate text-fg-muted">{item.snippet}</span>
                                                  {item.outcome && <Badge tone={OUTCOME_VIEW[item.outcome].tone}>{OUTCOME_VIEW[item.outcome].label}</Badge>}
                                             </span>
                                        </Link>
                                   </li>
                              );
                         })}
                    </ul>
               )}
          </div>
     );
}

/**
 * One mail of a conversation. Its text comes from outside, so it is rendered
 * as a text node only: tags in it stay visible as characters.
 *
 * @param props.message - The mail.
 * @param props.author - Who wrote a reply.
 * @param props.now - Current time.
 * @param props.timeZone - Zone of the shown times.
 */
function MessageCard({ message, author, now, timeZone }: { message: OutreachReplyMessage; author: string; now: Date; timeZone?: string }): ReactNode {
     if (message.direction === 'out') {
          const title = [message.step ? `Mail ${message.step}` : 'Mail', message.subject].filter(Boolean).join(': ');
          return (
               <details className="group rounded-lg border border-border text-small text-fg-muted">
                    <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
                         <Send aria-hidden className="size-4 shrink-0 text-fg-subtle" strokeWidth={1.75} />
                         <span className="min-w-0 flex-1">
                              <span className="block truncate font-medium text-fg">{title}</span>
                              <span className="block">Wysłany {formatSentAt(message.at, timeZone)}</span>
                         </span>
                         <span className="shrink-0 font-medium group-open:hidden">Rozwiń</span>
                         <span className="hidden shrink-0 font-medium group-open:inline">Zwiń</span>
                    </summary>
                    <p className="whitespace-pre-wrap break-words border-t border-border px-4 py-3 text-body text-fg">{message.body}</p>
               </details>
          );
     }
     const { reply, quoted } = splitQuoted(message.body);
     return (
          <article className="flex flex-col gap-3 rounded-lg border border-border bg-bg-raised p-4">
               <div className="flex gap-2">
                    <p className="min-w-0 flex-1 truncate text-body font-medium text-fg">{author}</p>
                    <p className="shrink-0 text-caption leading-5 text-fg-muted">{formatWhen(message.at, now, timeZone)}</p>
               </div>
               <p className="whitespace-pre-wrap break-words text-[16px] leading-6 text-fg lg:text-[15px]">{reply}</p>
               {quoted && (
                    <details className="text-small text-fg-muted">
                         <summary className="cursor-pointer font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">Pokaż cytowaną wiadomość</summary>
                         <p className="mt-2 whitespace-pre-wrap break-words border-l-2 border-border pl-3">{quoted}</p>
                    </details>
               )}
          </article>
     );
}

/** Props of {@link ReplyThreadView}. */
export interface ReplyThreadViewProps {
     thread: OutreachReplyThread;
     workspaceId: string;
     /** Address of the list, for the back arrow on a phone. */
     backHref: string;
     /** Whether the caller may decide (sender or admin). */
     canHandle: boolean;
     /** A decision is being saved: every button is off, so a second click does nothing. */
     busy: boolean;
     /** Offer campaign picked for a consent; the first one when null. */
     offerId: string | null;
     /** One-based place in the open list and its length; null when the conversation is not in it. */
     position: number | null;
     total: number;
     now: Date;
     timeZone?: string;
     onOfferChange: (id: string) => void;
     onConsent: () => void;
     onQuestion: () => void;
     onRefusal: () => void;
}

/**
 * One conversation: the mails the campaign sent, the answers, and "Co
 * odpisali?" with the three decisions. On a phone the decisions stay at the
 * bottom of the screen as full-width buttons.
 *
 * @param props - See {@link ReplyThreadViewProps}.
 */
export function ReplyThreadView({ thread, workspaceId, backHref, canHandle, busy, offerId, position, total, now, timeZone, onOfferChange, onConsent, onQuestion, onRefusal }: ReplyThreadViewProps): ReactNode {
     const person = [thread.contact, thread.email].filter(Boolean).join(', ');
     const gmail = gmailLink(thread.gmail_url);
     const plan = consentPlan(thread.offers, offerId);
     const waiting = !thread.handled_at;
     const action = 'h-12 w-full text-[15px] lg:h-control lg:text-body';
     const hint = 'hidden text-caption text-fg-muted lg:block';
     return (
          <div className="flex min-w-0 flex-1 flex-col lg:flex-row">
               <section aria-label="Rozmowa" className="flex min-w-0 flex-1 flex-col gap-3 p-4 lg:gap-4 lg:px-6 lg:py-5">
                    <div className="flex flex-wrap items-center gap-2">
                         <Link href={backHref} aria-label="Wróć do listy odpowiedzi" className="-ml-2 grid size-11 shrink-0 place-items-center rounded-md text-fg-muted hover:bg-bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-accent lg:hidden">
                              <ChevronLeft aria-hidden className="size-5" strokeWidth={1.75} />
                         </Link>
                         <div className="min-w-0 flex-1">
                              <h2 className="truncate text-heading text-fg">{thread.company}</h2>
                              {person && <p className="truncate text-small text-fg-muted">{person}</p>}
                              {position !== null && <p className="text-caption text-fg-muted lg:hidden">Odpowiedź {position} z {total}</p>}
                         </div>
                         {/* On a phone the thread opens from "Pytanie, odpiszę sam"; the header stays short */}
                         {gmail && (
                              <a href={gmail} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ variant: 'ghost' }), 'hidden lg:inline-flex')}>
                                   <ExternalLink aria-hidden strokeWidth={1.75} />
                                   Otwórz w Gmailu
                              </a>
                         )}
                    </div>
                    {thread.messages.map((m) => (
                         <MessageCard key={m.id} message={m} author={thread.contact || thread.email || thread.company} now={now} timeZone={timeZone} />
                    ))}
               </section>
               <aside aria-label="Co dalej" className="sticky bottom-0 flex flex-col gap-2 border-t border-border bg-bg-surface px-4 pb-8 pt-4 lg:static lg:w-80 lg:shrink-0 lg:gap-4 lg:border-l lg:border-t-0 lg:border-border-subtle lg:px-6 lg:py-5">
                    <h2 className="text-small font-medium text-fg-muted lg:text-[15px] lg:font-semibold lg:leading-[22px] lg:text-fg">Co odpisali?</h2>
                    {!waiting ? (
                         <p className="text-small text-fg-muted">
                              Obsłużone: {thread.outcome ? OUTCOME_VIEW[thread.outcome].label : 'tak'}, {formatWhen(thread.handled_at, now, timeZone)}
                         </p>
                    ) : !canHandle ? (
                         <p className="text-small text-fg-muted">Twoja rola pozwala tylko czytać odpowiedzi.</p>
                    ) : (
                         <div className="flex flex-col gap-2 lg:gap-4">
                              <div className="flex flex-col gap-1.5">
                                   {thread.offers.length > 1 && (
                                        <Select aria-label="Kampania z ofertą" value={plan.kind === 'add' ? plan.offer.id : ''} onChange={(e) => onOfferChange(e.target.value)} disabled={busy}>
                                             {thread.offers.map((o) => (
                                                  <option key={o.id} value={o.id}>{`${o.name} (${SEQUENCE_STATUS[o.status]?.label ?? o.status})`}</option>
                                             ))}
                                        </Select>
                                   )}
                                   <Button variant="primary" className={action} leadingIcon={<Check />} onClick={onConsent} disabled={busy || thread.blocked}>
                                        Zgoda, dodaj do oferty
                                   </Button>
                                   <p className={cn(hint, thread.blocked && 'block')}>{thread.blocked ? 'Ten adres jest na liście blokad, więc nie dostanie oferty.' : consentHint(plan)}</p>
                              </div>
                              <div className="flex flex-col gap-1.5">
                                   <Button className={action} leadingIcon={<CornerUpLeft />} onClick={onQuestion} disabled={busy}>
                                        Pytanie, odpiszę sam
                                   </Button>
                                   <p className={hint}>{gmail ? 'Otworzy wątek w Gmailu i zdejmie firmę z listy.' : 'Zdejmie firmę z listy. Odpisz ze swojej skrzynki.'}</p>
                              </div>
                              <div className="flex flex-col gap-1.5">
                                   <Button variant="danger" className={action} leadingIcon={<Ban />} onClick={onRefusal} disabled={busy}>
                                        Odmowa, nie pisz więcej
                                   </Button>
                                   <p className={hint}>Adres trafi na listę blokad.</p>
                              </div>
                         </div>
                    )}
                    <div className="hidden flex-col gap-1.5 border-t border-border-subtle pt-4 text-small text-fg-muted lg:flex">
                         <p className="text-caption font-medium">O firmie</p>
                         {thread.about && <p className="text-fg">{thread.about}</p>}
                         <p>
                              Kampania:{' '}
                              <Link href={`/outreach/${workspaceId}/sequences/${thread.sequence.id}?tab=wyniki`} className="font-medium text-accent-text hover:underline">
                                   {thread.sequence.name}
                              </Link>
                         </p>
                    </div>
               </aside>
          </div>
     );
}

/** What the toast says after each decision. */
const DONE: Record<OutreachReplyOutcome, string> = {
     consent: 'Zgoda zapisana, firma dodana do oferty',
     question: 'Zdjęte z listy. Odpisz w swojej skrzynce.',
     refusal: 'Odmowa zapisana, adres na liście blokad',
};

/**
 * Replies tab of a space: the list on the left, the open conversation on the
 * right. On a phone the list and the conversation are separate screens. The
 * open list and conversation live in the address, so a notification can lead
 * straight to one conversation.
 *
 * @param props.workspaceId - Space.
 * @param props.role - Caller's role.
 */
export default function RepliesTab({ workspaceId, role }: { workspaceId: string; role: OutreachRole }) {
     const router = useRouter();
     const searchParams = useSearchParams();
     const filter = parseReplyFilter(searchParams.get('filter'));
     const replyId = searchParams.get('reply');
     const { data: list, isLoading } = useGetOutreachRepliesQuery({ workspaceId, filter }, { refetchOnMountOrArgChange: true });
     const items = list?.items ?? [];
     // On a wide screen the first conversation is open from the start, like in a mail program
     const shownId = replyId ?? items[0]?.id ?? null;
     const { data: thread, isError } = useGetOutreachReplyQuery(shownId ?? skipToken);
     const [handle, { isLoading: saving }] = useHandleOutreachReplyMutation();
     const [createSequence, { isLoading: creating }] = useCreateOutreachSequenceMutation();
     const [offerId, setOfferId] = useState<string | null>(null);
     const [question, setQuestion] = useState<'create' | 'confirm' | null>(null);

     if (isLoading) return <Loader />;
     const current = thread && thread.id === shownId ? thread : undefined;
     const plan = current ? consentPlan(current.offers, offerId) : null;
     const index = items.findIndex((i) => i.id === shownId);

     /**
      * Saves a decision and opens the next waiting conversation.
      *
      * @param outcome - What the person decided.
      * @param offer - Offer campaign and confirmation, for a consent.
      */
     const decide = async (outcome: OutreachReplyOutcome, offer: { sequenceId?: string; confirmed?: boolean } = {}) => {
          if (!current) return;
          try {
               const result = await handle({ id: current.id, workspaceId, outcome, ...offer }).unwrap();
               setQuestion(null);
               toast.success(result.already ? 'Ta odpowiedź była już obsłużona' : DONE[outcome]);
               const next = nextWaiting(items, current.id);
               if (next) router.replace(repliesHref(workspaceId, { filter, reply: next }));
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     /** Creates the offer draft the space lacks and records the consent into it. */
     const createOfferAndConsent = async () => {
          try {
               const { id } = await createSequence({ workspaceId, name: OFFER_DRAFT_NAME, kind: 'offer' }).unwrap();
               await decide('consent', { sequenceId: id });
          } catch (err) {
               toast.error(errorText(err));
          }
     };

     const onConsent = () => {
          if (!plan) return;
          if (plan.kind === 'create') setQuestion('create');
          else if (plan.confirm) setQuestion('confirm');
          else void decide('consent', { sequenceId: plan.offer.id });
     };

     const onQuestion = () => {
          const url = gmailLink(current?.gmail_url ?? null);
          // Opened in the click itself, so the browser does not block the new tab
          if (url) window.open(url, '_blank', 'noopener,noreferrer');
          void decide('question');
     };

     return (
          <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
               <div className={cn('lg:w-80 lg:shrink-0 lg:border-r lg:border-border-subtle', replyId && 'hidden lg:block')}>
                    <RepliesListView workspaceId={workspaceId} items={items} counts={list?.counts ?? { open: 0, all: 0 }} filter={filter} selectedId={shownId} now={new Date()} />
               </div>
               <div className={cn('min-w-0 flex-1 flex-col lg:flex', replyId ? 'flex' : 'hidden')}>
                    {current ? (
                         <ReplyThreadView
                              key={current.id}
                              thread={current}
                              workspaceId={workspaceId}
                              backHref={repliesHref(workspaceId, { filter })}
                              canHandle={can(role, 'sender')}
                              busy={saving || creating}
                              offerId={offerId}
                              position={index >= 0 ? index + 1 : null}
                              total={items.length}
                              now={new Date()}
                              onOfferChange={setOfferId}
                              onConsent={onConsent}
                              onQuestion={onQuestion}
                              onRefusal={() => void decide('refusal')}
                         />
                    ) : shownId && !isError ? (
                         <Loader />
                    ) : (
                         <EmptyState
                              icon={<Inbox />}
                              title={shownId ? 'Nie ma takiej odpowiedzi' : 'Brak odpowiedzi do obsłużenia'}
                              description={shownId ? 'Mogła zostać usunięta razem z odbiorcą albo należy do innej przestrzeni.' : 'Gdy ktoś odpisze na kampanię, zobaczysz tu jego wiadomość i trzy przyciski: zgoda, pytanie, odmowa.'}
                              className="py-10"
                         />
                    )}
               </div>
               <Dialog
                    open={question === 'create'}
                    onClose={() => setQuestion(null)}
                    size="confirm"
                    title="Utworzyć szkic oferty?"
                    description="W tej przestrzeni nie ma jeszcze kampanii z ofertą."
                    footer={
                         <>
                              <Button onClick={() => setQuestion(null)}>Anuluj</Button>
                              <Button variant="primary" onClick={createOfferAndConsent} disabled={saving || creating}>Utwórz szkic i zapisz zgodę</Button>
                         </>
                    }
               >
                    <p className="text-body text-fg-muted">Powstanie szkic kampanii „{OFFER_DRAFT_NAME}”, a {current?.company ?? 'firma'} trafi do niego ze zgodą zapisaną z datą odpowiedzi. Szkic niczego nie wysyła, dopóki go nie uruchomisz.</p>
               </Dialog>
               <Dialog
                    open={question === 'confirm'}
                    onClose={() => setQuestion(null)}
                    size="confirm"
                    title="Ta kampania już wysyła"
                    description="Dodanie firmy teraz oznacza, że dostanie ofertę od razu."
                    footer={
                         <>
                              <Button onClick={() => setQuestion(null)}>Anuluj</Button>
                              <Button variant="primary" onClick={() => plan?.kind === 'add' && void decide('consent', { sequenceId: plan.offer.id, confirmed: true })} disabled={saving}>Dodaj i zapisz zgodę</Button>
                         </>
                    }
               >
                    <p className="text-body text-fg-muted">{current?.company ?? 'Firma'} dostanie pierwszy mail kampanii „{plan?.kind === 'add' ? plan.offer.name : ''}” w najbliższym oknie wysyłki. Nokan wyśle go sam.</p>
               </Dialog>
          </div>
     );
}
