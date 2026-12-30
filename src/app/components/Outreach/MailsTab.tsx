'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Mail, Plus, Send, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Field, IconButton, Input, Select, Textarea } from '@/components/ui';
import { usePreviewOutreachStepQuery, useSendOutreachStepTestMutation } from '@/app/store/outreachApi';
import type { OutreachEnrollment, OutreachPreview, OutreachSequence, OutreachStep } from '@/app/types/outreachTypes';
import { cn } from '@/lib/utils';
import ActionMenu from './ActionMenu';
import { fieldLabel } from './recipientFields';
import { draftFields, draftProblems, fieldChoices, fieldToken, insertAtCursor, toStored, type DraftProblems, type FieldChoice, type StepDraft } from './mailFields';
import type { MailsDraft } from './useMailsDraft';
import { errorText } from './shared';

/** Most mails a campaign can have (the server's limit). */
const MAX_MAILS = 7;
/** Pause in typing before the preview is rendered again. */
const PREVIEW_DELAY_MS = 400;

/** Control of the editor a field can be inserted into. */
type FieldTarget = 'subject' | 'body';

/** What the preview column shows instead of a mail. */
type PreviewState = 'empty' | 'loading' | 'failed' | 'ready';

/**
 * Returns a value that follows `value` after it has stopped changing.
 *
 * @param value - Value that changes with every key.
 * @param ms - Pause to wait for.
 * @returns The value as it was `ms` ago at the latest.
 */
function useSettled<T>(value: T, ms: number): T {
     const [settled, setSettled] = useState(value);
     useEffect(() => {
          const timer = setTimeout(() => setSettled(value), ms);
          return () => clearTimeout(timer);
     }, [value, ms]);
     return settled;
}

/**
 * @param from - Sender as the server formats it, e.g. `Seb <seb@heywesele.pl>`.
 * @returns The same for a sentence: `Seb, seb@heywesele.pl`.
 */
function readableSender(from: string): string {
     const match = /^(.*) <([^<>]+)>$/.exec(from);
     return match ? `${match[1]}, ${match[2]}` : from;
}

/**
 * Mails tab of a campaign: the list of mails, the editor of the chosen one and
 * its preview for a chosen company, with a test mail to the caller.
 *
 * @param props.sequence - Campaign.
 * @param props.recipients - Its recipients; the preview walks through them.
 * @param props.mails - Drafts and autosave, kept by the campaign view.
 * @param props.editable - Whether the mails may be changed now.
 * @param props.canSend - Whether the caller is a sender or admin (may send a test).
 * @param props.lockedReason - Why the mails cannot be changed, when a sender could otherwise.
 */
export default function MailsTab({ sequence, recipients, mails, editable, canSend, lockedReason }: { sequence: OutreachSequence; recipients: OutreachEnrollment[]; mails: MailsDraft; editable: boolean; canSend: boolean; lockedReason?: string | null }) {
     const [chosen, setChosen] = useState(0);
     const [recipientAt, setRecipientAt] = useState(0);
     const [touched, setTouched] = useState(false);
     const [sendTest, { isLoading: sending }] = useSendOutreachStepTestMutation();
     const subjectRef = useRef<HTMLInputElement>(null);
     const bodyRef = useRef<HTMLTextAreaElement>(null);
     const target = useRef<FieldTarget>('body');

     const selected = Math.min(chosen, Math.max(0, mails.drafts.length - 1));
     const draft = mails.drafts[selected];
     const recipientIndex = Math.min(recipientAt, Math.max(0, recipients.length - 1));
     const recipient = recipients[recipientIndex];
     const known = mails.customFields;

     const storedSubject = draft ? toStored(draft, known).subject : '';
     const storedBody = draft ? toStored(draft, known).body : '';
     const text = useSettled(`${storedSubject}\u0000${storedBody}`, PREVIEW_DELAY_MS);
     const [subject, body] = text.split('\u0000');
     const hasText = !!(subject.trim() || body.trim());
     const { data: preview, isError } = usePreviewOutreachStepQuery({ sequenceId: sequence.id, position: selected, contactId: recipient?.contact.id ?? null, draft: { subject, body } }, { skip: !hasText });

     if (!draft) return null;

     /** Puts a field where the cursor was in the last used control. @param name - Field to insert. */
     const insert = (name: string) => {
          const which = target.current;
          const el = which === 'subject' ? subjectRef.current : bodyRef.current;
          const value = draft[which];
          const next = insertAtCursor(value, el?.selectionStart ?? value.length, el?.selectionEnd ?? value.length, fieldToken(name, draft));
          setTouched(true);
          mails.edit(selected, { [which]: next.text });
          requestAnimationFrame(() => {
               el?.focus();
               el?.setSelectionRange(next.caret, next.caret);
          });
     };

     /** Saves what is typed, then sends the chosen mail to the caller's own address. */
     const sendToSelf = async () => {
          setTouched(true);
          if (!(await mails.flush())) return void toast.error('Najpierw popraw maila: nie udało się go zapisać');
          if (selected >= mails.savedCount) return void toast.error('Najpierw napisz temat i treść tego maila');
          try {
               const res = await sendTest({ sequenceId: sequence.id, position: selected, contactId: recipient?.contact.id ?? null }).unwrap();
               toast.success(`Test wysłany na ${res.to}`);
          } catch (err) {
               toast.error(errorText(err, 'Nie udało się wysłać testu'));
          }
     };

     return (
          <MailsTabView
               drafts={mails.drafts}
               selected={selected}
               editable={editable}
               canSend={canSend}
               lockedReason={lockedReason}
               problems={touched ? draftProblems(draft, selected) : {}}
               saveError={mails.error}
               choices={fieldChoices(known)}
               emptyValues={draftFields(draft, known).map((name) => ({ name, label: fieldLabel(name), value: draft.fallbacks[name] ?? '' }))}
               preview={hasText ? preview ?? null : null}
               previewState={!hasText ? 'empty' : preview ? 'ready' : isError ? 'failed' : 'loading'}
               recipientName={recipient?.contact.company.name ?? null}
               recipientPosition={recipientIndex + 1}
               recipientTotal={recipients.length}
               sending={sending}
               subjectRef={subjectRef}
               bodyRef={bodyRef}
               onSelect={setChosen}
               onAdd={() => {
                    mails.add();
                    setChosen(mails.drafts.length);
                    setTouched(false);
               }}
               onRemove={() => mails.remove(selected)}
               onEdit={(change) => {
                    setTouched(true);
                    mails.edit(selected, change);
               }}
               onEmptyValue={(name, value) => mails.edit(selected, { fallbacks: { ...draft.fallbacks, [name]: value } })}
               onInsert={insert}
               onFocusField={(which) => {
                    target.current = which;
               }}
               onPrev={() => setRecipientAt(recipientIndex - 1)}
               onNext={() => setRecipientAt(recipientIndex + 1)}
               onSendTest={() => void sendToSelf()}
          />
     );
}

/** Props of {@link MailsTabView}. */
export interface MailsTabViewProps {
     drafts: StepDraft[];
     /** Index of the mail in the editor. */
     selected: number;
     editable: boolean;
     canSend: boolean;
     lockedReason?: string | null;
     /** Problems of the chosen mail, shown at its controls. */
     problems: DraftProblems;
     /** Why the last save failed, shown at the body. */
     saveError: string | null;
     choices: { buttons: FieldChoice[]; more: FieldChoice[] };
     /** Rows of the "when the field is empty" table. */
     emptyValues: Array<FieldChoice & { value: string }>;
     preview: OutreachPreview | null;
     previewState: PreviewState;
     /** Company the preview is rendered for; null for the sample recipient. */
     recipientName: string | null;
     recipientPosition: number;
     recipientTotal: number;
     sending: boolean;
     subjectRef?: RefObject<HTMLInputElement | null>;
     bodyRef?: RefObject<HTMLTextAreaElement | null>;
     onSelect: (index: number) => void;
     onAdd: () => void;
     onRemove: () => void;
     onEdit: (change: Partial<StepDraft>) => void;
     onEmptyValue: (name: string, value: string) => void;
     onInsert: (name: string) => void;
     onFocusField: (which: FieldTarget) => void;
     onPrev: () => void;
     onNext: () => void;
     onSendTest: () => void;
}

/**
 * Layout of the Mails tab, without data loading: three columns on a desktop,
 * one under another on a phone.
 *
 * @param props - {@link MailsTabViewProps}.
 */
export function MailsTabView(props: MailsTabViewProps) {
     const { drafts, selected, editable, problems, saveError, choices, emptyValues } = props;
     const draft = drafts[selected];
     return (
          // On desktop the tab fills the window under the 52px top bar and the 44px tab bar; each column scrolls on its own
          <div className="flex min-h-0 flex-1 flex-col lg:h-[calc(100dvh-96px)] lg:flex-none lg:flex-row lg:overflow-hidden">
               <nav aria-label="Maile kampanii" className="flex shrink-0 flex-col gap-2 border-b border-border-subtle p-4 md:px-6 lg:w-[232px] lg:overflow-y-auto lg:border-b-0 lg:border-r lg:py-5 lg:pr-4">
                    {drafts.map((step, i) => (
                         <div key={i} className="flex flex-col gap-2">
                              {i > 0 && <p className="px-3 text-caption text-fg-muted">Bez odpowiedzi po {step.delay_days} dniach roboczych:</p>}
                              <button
                                   type="button"
                                   aria-current={i === selected ? 'step' : undefined}
                                   onClick={() => props.onSelect(i)}
                                   className={cn(
                                        'flex w-full items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left text-body text-fg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                                        i === selected ? 'border-border-control bg-bg-active' : 'border-transparent hover:bg-bg-hover',
                                   )}
                              >
                                   <Mail aria-hidden className={cn('mt-0.5 size-4 shrink-0', i === selected ? 'text-accent-text' : 'text-fg-subtle')} />
                                   <span className="min-w-0 flex-1">
                                        <span className="block font-medium">Mail {i + 1}</span>
                                        <span className="block truncate text-caption text-fg-muted">{step.subject.trim() || 'bez tematu'}</span>
                                   </span>
                              </button>
                         </div>
                    ))}
                    <p className="px-3 py-1 text-caption text-fg-muted">Bez odpowiedzi: koniec, nic więcej nie wychodzi.</p>
                    {editable && drafts.length < MAX_MAILS && (
                         <Button leadingIcon={<Plus />} onClick={props.onAdd} className="w-full">
                              Dodaj przypomnienie
                         </Button>
                    )}
               </nav>

               <div className="flex min-w-0 flex-1 flex-col gap-4 p-4 md:px-6 md:py-5 lg:overflow-y-auto">
                    {props.lockedReason && <p className="rounded-md border border-border bg-bg-raised px-3 py-2 text-small text-fg-muted">{props.lockedReason}</p>}
                    <fieldset disabled={!editable} className="flex min-w-0 flex-col gap-4">
                         {(selected > 0 || drafts.length > 1) && (
                              <div className="flex flex-wrap items-center gap-3">
                                   {selected > 0 && (
                                        <>
                                             <label className="flex items-center gap-2 text-small text-fg-muted">
                                                  po
                                                  <Input size="sm" type="number" min={1} max={60} wrapperClassName="w-16" invalid={!!problems.delay} value={String(draft.delay_days)} onChange={(e) => props.onEdit({ delay_days: Number(e.target.value) })} aria-label={`Opóźnienie maila ${selected + 1}`} />
                                                  dniach roboczych bez odpowiedzi
                                             </label>
                                             <Select size="sm" wrapperClassName="w-44" value={draft.mode} onChange={(e) => props.onEdit({ mode: e.target.value as OutreachStep['mode'] })} aria-label={`Tryb maila ${selected + 1}`}>
                                                  <option value="reply">w tym samym wątku</option>
                                                  <option value="new_thread">jako nowy wątek</option>
                                             </Select>
                                        </>
                                   )}
                                   <span className="flex-1" />
                                   {editable && <IconButton size="sm" aria-label={`Usuń mail ${selected + 1}`} icon={<Trash2 />} onClick={props.onRemove} />}
                                   {problems.delay && <p className="w-full text-caption text-danger">{problems.delay}</p>}
                              </div>
                         )}
                         <Field label="Temat" htmlFor="mail-subject" error={problems.subject}>
                              <Input id="mail-subject" ref={props.subjectRef} invalid={!!problems.subject} value={draft.subject} onFocus={() => props.onFocusField('subject')} onChange={(e) => props.onEdit({ subject: e.target.value })} />
                         </Field>
                         {editable && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                   <span className="mr-1 text-caption font-medium text-fg-muted">Wstaw pole</span>
                                   {choices.buttons.map((field) => (
                                        // Keeps the focus (and the cursor) in the text while the button is pressed
                                        <Button key={field.name} size="sm" onMouseDown={(e) => e.preventDefault()} onClick={() => props.onInsert(field.name)}>
                                             {field.label}
                                        </Button>
                                   ))}
                                   <ActionMenu align="start" trigger={<Button size="sm" trailingIcon={<ChevronDown />}>Więcej</Button>} items={choices.more.map((field) => ({ label: field.label, onSelect: () => props.onInsert(field.name) }))} />
                              </div>
                         )}
                         <Field label="Treść" htmlFor="mail-body" error={problems.body ?? saveError} help={draft.raw ? 'Ten mail ma w tekście nawiasy kwadratowe, dlatego pola są tu zapisane jako {{pole}}.' : undefined}>
                              <Textarea id="mail-body" ref={props.bodyRef} rows={14} invalid={!!(problems.body ?? saveError)} value={draft.body} onFocus={() => props.onFocusField('body')} onChange={(e) => props.onEdit({ body: e.target.value })} className="resize-y" />
                         </Field>
                         {emptyValues.length > 0 && (
                              <div className="flex flex-col gap-2 rounded-lg border border-border bg-bg-raised px-4 py-3">
                                   <p className="text-small font-medium text-fg">Gdy pole jest puste</p>
                                   <div className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5">
                                        {emptyValues.map((field) => (
                                             <label key={field.name} className="contents text-small text-fg-muted">
                                                  <span className="truncate">{field.label}</span>
                                                  <Input size="sm" value={field.value} placeholder="nic nie wstawiaj" onChange={(e) => props.onEmptyValue(field.name, e.target.value)} />
                                             </label>
                                        ))}
                                   </div>
                              </div>
                         )}
                    </fieldset>
               </div>

               <MailPreviewPane {...props} />
          </div>
     );
}

/**
 * Preview column: whose mail it is, the sender, the rendered mail and the test button.
 *
 * @param props - The preview part of {@link MailsTabViewProps}.
 */
function MailPreviewPane({ preview, previewState, recipientName, recipientPosition, recipientTotal, canSend, sending, onPrev, onNext, onSendTest }: MailsTabViewProps) {
     return (
          <aside aria-label="Podgląd" className="flex shrink-0 flex-col gap-4 border-t border-border-subtle bg-bg-surface p-4 md:px-6 md:py-5 lg:w-[380px] lg:overflow-y-auto lg:border-l lg:border-t-0">
               <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                         <p className="text-caption font-medium text-fg-muted">Podgląd dla</p>
                         <p className="truncate text-body font-medium text-fg">{recipientName ?? 'Przykładowy odbiorca'}</p>
                    </div>
                    {recipientTotal > 0 && (
                         <div className="flex items-center gap-1">
                              <IconButton size="sm" aria-label="Poprzedni odbiorca" icon={<ChevronLeft />} onClick={onPrev} disabled={recipientPosition <= 1} />
                              <span className="text-caption tabular-nums text-fg-muted">
                                   {recipientPosition} z {recipientTotal}
                              </span>
                              <IconButton size="sm" aria-label="Następny odbiorca" icon={<ChevronRight />} onClick={onNext} disabled={recipientPosition >= recipientTotal} />
                         </div>
                    )}
               </div>
               {preview && <p className="text-caption text-fg-muted">Od: {preview.from ? readableSender(preview.from) : 'brak skrzynki w puli, wybierz ją w zakładce Wysyłka'}</p>}
               <div className="flex flex-col gap-3 rounded-lg border border-border bg-bg-raised p-4">
                    {previewState === 'empty' && <p className="text-small text-fg-subtle">Napisz temat albo treść, żeby zobaczyć podgląd.</p>}
                    {previewState === 'loading' && <p className="text-small text-fg-subtle">Wczytuję podgląd…</p>}
                    {previewState === 'failed' && <p className="text-small text-danger">Nie udało się wczytać podglądu.</p>}
                    {preview && (
                         <>
                              <p className="break-words text-body font-semibold text-fg">{preview.subject}</p>
                              <pre className="whitespace-pre-wrap break-words font-sans text-small text-fg">{preview.message}</pre>
                              {preview.missing.length > 0 && <p className="text-small text-warning">Ta firma nie ma wartości: {preview.missing.map(fieldLabel).join(', ')}</p>}
                              <p className="border-t border-border-subtle pt-3 text-caption text-fg-subtle">Dane firmy, polityka prywatności i link wypisu dodają się same.</p>
                         </>
                    )}
               </div>
               {canSend && (
                    <Button leadingIcon={<Send />} onClick={onSendTest} disabled={sending}>
                         Wyślij test do siebie
                    </Button>
               )}
          </aside>
     );
}
