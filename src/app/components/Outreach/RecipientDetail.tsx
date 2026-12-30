'use client';

import { useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Dialog, Field, IconButton, Input, Select } from '@/components/ui';
import { usePreviewOutreachStepQuery, useRemoveOutreachEnrollmentMutation, useSetOutreachContactConsentMutation, useUpdateOutreachEnrollmentMutation } from '@/app/store/outreachApi';
import type { OutreachConsent, OutreachPreview, OutreachSequence } from '@/app/types/outreachTypes';
import { errorText } from './shared';
import { personName, recipientFormFields, withField, type AnnotatedRecipient, type CampaignField, type RecipientFormField } from './recipientFields';

/** Consent options as the owner reads them. */
const CONSENT_OPTIONS: Array<{ value: OutreachConsent; label: string }> = [
     { value: 'none', label: 'Brak, jeszcze nie pytaliśmy' },
     { value: 'asked', label: 'Zapytany' },
     { value: 'granted', label: 'Zgoda' },
     { value: 'refused', label: 'Odmowa' },
];

/** Props of {@link RecipientDetailView}. */
export interface RecipientDetailViewProps {
     recipient: AnnotatedRecipient;
     /** Inputs of the form. */
     fields: RecipientFormField[];
     /** Whether the caller may change the recipient. */
     editable: boolean;
     /** Rendered mail, or null while there is none (no mail saved yet or still loading). */
     preview: OutreachPreview | null;
     /** Whether loading the preview failed. */
     previewFailed?: boolean;
     /** Whether the campaign has a saved mail to preview. */
     hasMail: boolean;
     /** One-based place in the filtered list and its length. */
     position: number;
     total: number;
     onPrev: () => void;
     onNext: () => void;
     /** Closes the panel (the back button on a phone). */
     onClose: () => void;
     /** Saves one field; called when an input loses focus with a changed value. */
     onFieldCommit: (name: string, value: string) => void;
     onConsentChange: (status: OutreachConsent) => void;
     /** Removes the recipient; absent when a mail already went out. */
     onRemove?: () => void;
     /** Pauses or resumes the mails to this recipient; absent when the recipient gets no more mails anyway. */
     onTogglePause?: () => void;
}

/**
 * Panel of the selected company: its fields, consent and the mail it will get.
 * Presentational, so it renders without the store.
 *
 * @param props - See {@link RecipientDetailViewProps}.
 */
export function RecipientDetailView({ recipient, fields, editable, preview, previewFailed = false, hasMail, position, total, onPrev, onNext, onClose, onFieldCommit, onConsentChange, onRemove, onTogglePause }: RecipientDetailViewProps): ReactNode {
     const { row } = recipient;
     const person = [personName(row), row.contact.email].filter(Boolean).join(', ');
     return (
          <div className="flex flex-col gap-4 p-4 md:px-6 md:py-5">
               <div className="flex items-start gap-2">
                    <IconButton aria-label="Wróć do listy" size="sm" icon={<ChevronLeft />} onClick={onClose} className="lg:hidden" />
                    <div className="min-w-0 flex-1">
                         <h2 className="truncate text-heading text-fg">{row.contact.company.name}</h2>
                         <p className="truncate text-small text-fg-muted">{person}</p>
                    </div>
                    <div className="flex items-center gap-1">
                         <IconButton aria-label="Poprzedni odbiorca" size="sm" icon={<ChevronLeft />} onClick={onPrev} disabled={position <= 1} />
                         <span className="text-caption tabular-nums text-fg-muted">{position} z {total}</span>
                         <IconButton aria-label="Następny odbiorca" size="sm" icon={<ChevronRight />} onClick={onNext} disabled={position >= total} />
                    </div>
               </div>
               <fieldset disabled={!editable} className="flex min-w-0 flex-col gap-4">
                    {fields.map((field) => (
                         <Field
                              key={field.name}
                              label={field.label}
                              htmlFor={`rcp-${field.name}`}
                              help={field.missing ? 'Mail używa tego pola, a u tej firmy jest puste.' : field.used ? undefined : 'Obecne maile nie używają tego pola.'}
                         >
                              <Input
                                   id={`rcp-${field.name}`}
                                   defaultValue={field.value}
                                   onBlur={(e) => e.target.value.trim() !== field.value && onFieldCommit(field.name, e.target.value.trim())}
                                   onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                              />
                         </Field>
                    ))}
                    <Field label="Zgoda na ofertę" htmlFor="rcp-consent">
                         <Select id="rcp-consent" value={row.contact.consent_status} onChange={(e) => onConsentChange(e.target.value as OutreachConsent)}>
                              {CONSENT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                         </Select>
                    </Field>
               </fieldset>
               <div className="flex flex-col gap-2">
                    <p className="text-caption font-medium text-fg-muted">Taki mail dostanie ta firma</p>
                    <div className="flex flex-col gap-3 rounded-lg border border-border bg-bg-raised p-4">
                         {!hasMail ? (
                              <p className="text-small text-fg-subtle">Najpierw napisz i zapisz maila w zakładce Maile.</p>
                         ) : previewFailed ? (
                              <p className="text-small text-danger">Nie udało się wczytać podglądu.</p>
                         ) : !preview ? (
                              <p className="text-small text-fg-subtle">Wczytuję podgląd…</p>
                         ) : (
                              <>
                                   <p className="text-body font-semibold text-fg">{preview.subject}</p>
                                   <pre className="whitespace-pre-wrap break-words font-sans text-small text-fg">{preview.body}</pre>
                              </>
                         )}
                    </div>
               </div>
               {editable && (onTogglePause || onRemove) && (
                    <div className="flex flex-wrap gap-2">
                         {onTogglePause && (
                              <Button size="sm" leadingIcon={row.status === 'paused' ? <Play /> : <Pause />} onClick={onTogglePause}>
                                   {row.status === 'paused' ? 'Wznów wysyłkę do tej firmy' : 'Wstrzymaj wysyłkę do tej firmy'}
                              </Button>
                         )}
                         {onRemove && <Button size="sm" variant="danger" leadingIcon={<Trash2 />} onClick={onRemove}>Usuń z kampanii</Button>}
                    </div>
               )}
          </div>
     );
}

/**
 * Selected company with saving: a changed field is stored when the input loses
 * focus and the preview refreshes from the server; consent is stored on change.
 *
 * @param props.workspaceId - Space.
 * @param props.sequence - Campaign.
 * @param props.recipient - Selected recipient.
 * @param props.fields - Custom fields of the campaign.
 * @param props.editable - Whether the caller is a sender or admin.
 * @param props.position - One-based place in the filtered list.
 * @param props.total - Length of the filtered list.
 * @param props.onPrev - Selects the previous recipient.
 * @param props.onNext - Selects the next recipient.
 * @param props.onClose - Clears the selection.
 */
export default function RecipientDetail({ workspaceId, sequence, recipient, fields, editable, position, total, onPrev, onNext, onClose }: { workspaceId: string; sequence: OutreachSequence; recipient: AnnotatedRecipient; fields: CampaignField[]; editable: boolean; position: number; total: number; onPrev: () => void; onNext: () => void; onClose: () => void }) {
     const { row } = recipient;
     const hasMail = sequence.steps.length > 0;
     const step = Math.min(row.next_step, Math.max(0, sequence.steps.length - 1));
     const { data: preview, isError: previewFailed } = usePreviewOutreachStepQuery({ sequenceId: sequence.id, position: step, contactId: row.contact.id }, { skip: !hasMail });
     const [update] = useUpdateOutreachEnrollmentMutation();
     const [setConsent] = useSetOutreachContactConsentMutation();
     const [remove] = useRemoveOutreachEnrollmentMutation();
     const [confirmRefusal, setConfirmRefusal] = useState(false);
     /** Fields as last sent for one recipient, so quick edits build on each other. */
     const sent = useRef<{ id: string; variables: Record<string, string> } | null>(null);

     /** @param action - Server call. @returns Whether it succeeded; failures are toasted. */
     const run = async (action: () => Promise<unknown>): Promise<boolean> => {
          try {
               await action();
               return true;
          } catch (err) {
               toast.error(errorText(err));
               return false;
          }
     };

     const commitField = (name: string, value: string) => {
          const base = sent.current?.id === row.id ? sent.current.variables : row.variables;
          const variables = withField(base, name, value);
          sent.current = { id: row.id, variables };
          void run(() => update({ id: row.id, sequenceId: sequence.id, data: { variables } }).unwrap()).then((ok) => {
               // A failed save must not leak into the next one; fall back to what the server has.
               if (!ok && sent.current?.variables === variables) sent.current = null;
          });
     };

     const saveConsent = (status: OutreachConsent) => run(() => setConsent({ workspaceId, sequenceId: sequence.id, contactId: row.contact.id, status, source: 'manual' }).unwrap());

     return (
          <>
               <RecipientDetailView
                    key={row.id}
                    recipient={recipient}
                    fields={recipientFormFields(fields, recipient)}
                    editable={editable}
                    preview={preview ?? null}
                    previewFailed={previewFailed}
                    hasMail={hasMail}
                    position={position}
                    total={total}
                    onPrev={onPrev}
                    onNext={onNext}
                    onClose={onClose}
                    onFieldCommit={commitField}
                    onConsentChange={(status) => (status === 'refused' ? setConfirmRefusal(true) : void saveConsent(status))}
                    onTogglePause={row.status === 'active' || row.status === 'paused' ? () => void run(() => update({ id: row.id, sequenceId: sequence.id, data: { status: row.status === 'paused' ? 'active' : 'paused' } }).unwrap()) : undefined}
                    onRemove={row.sent_count === 0 ? async () => (await run(() => remove({ id: row.id, sequenceId: sequence.id }).unwrap())) && onClose() : undefined}
               />
               <Dialog
                    open={confirmRefusal}
                    onClose={() => setConfirmRefusal(false)}
                    title="Zapisać odmowę?"
                    size="confirm"
                    footer={
                         <>
                              <Button onClick={() => setConfirmRefusal(false)}>Anuluj</Button>
                              <Button variant="danger-solid" onClick={async () => { setConfirmRefusal(false); await saveConsent('refused'); }}>Zapisz odmowę</Button>
                         </>
                    }
               >
                    <p className="text-body text-fg-muted">Adres {row.contact.email} trafi na listę blokad tej przestrzeni i nie dostanie już żadnego maila z jej kampanii.</p>
               </Dialog>
          </>
     );
}
