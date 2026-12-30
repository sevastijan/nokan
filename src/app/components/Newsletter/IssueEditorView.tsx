'use client';

import { useState, type ReactNode } from 'react';
import { BookOpen, Calendar, ExternalLink, Mail, Plus, Send, Trash2, type LucideIcon } from 'lucide-react';
import { Button, Field, IconButton, Input, Select, Textarea } from '@/components/ui';
import type { NewsletterAudience, NewsletterTemplateId } from '@/app/types/newsletterTypes';
import { cn } from '@/lib/utils';
import { FIELD_LABELS, MAX_ROWS, TEMPLATE_CHOICES, emptyRow, fieldSummary, visibleFields, type DraftContent, type DraftRow, type IssueDraft, type IssueFieldId } from './issueDraft';

/** Icon of each layout in the picker. */
const TEMPLATE_ICONS: Record<NewsletterTemplateId, LucideIcon> = { feature: Mail, deadline: Calendar, reminder: BookOpen, presentation: Send };

/** What the preview column shows instead of a mail. */
export type IssuePreviewState = 'loading' | 'failed' | 'ready';

/** Props of {@link IssueEditorView}. */
export interface IssueEditorViewProps {
     draft: IssueDraft;
     /** Whether the issue may be changed now: a draft, opened by a sender. */
     editable: boolean;
     /** Whether the caller is a sender or admin (may send a test). */
     canSend: boolean;
     /** Lists of the space the draft can go to, with their sizes in the label. */
     lists: Array<{ id: string; label: string }>;
     /** List the issue is on. */
     listId: string;
     /** Who the issue can go to, with the number of people in the label. */
     audiences: Array<{ id: NewsletterAudience; label: string }>;
     /** Who the issue goes to. */
     audience: NewsletterAudience;
     /** Name of the list, whose logo and colours the mail takes. */
     brandName: string;
     /** Why the draft is not saved yet, each starting with the name of its field. */
     problems: string[];
     /** Why the server refused or failed the last save. */
     saveError: string | null;
     /** Template field whose editor is open. */
     openField: IssueFieldId | null;
     /** Rendered mail: the HTML the test and the real mails carry. */
     preview: { html: string } | null;
     previewState: IssuePreviewState;
     /** A test mail is being sent. */
     testing: boolean;
     /** A picture is being uploaded. */
     uploading: boolean;
     onTemplate: (id: NewsletterTemplateId) => void;
     onList: (listId: string) => void;
     onAudience: (audience: NewsletterAudience) => void;
     onChange: (change: Partial<Pick<IssueDraft, 'subject' | 'preheader' | 'body'>>) => void;
     onContent: (change: Partial<DraftContent>) => void;
     onOpenField: (field: IssueFieldId | null) => void;
     onUpload: (file: File, alt: string) => void;
     onSendTest: () => void;
     onFullPreview: () => void;
}

/**
 * Layout of the issue editor, without data loading: templates, the form with
 * the fields of the chosen template and the phone preview; three columns on a
 * desktop, one under another on a phone.
 *
 * @param props - {@link IssueEditorViewProps}.
 */
export function IssueEditorView(props: IssueEditorViewProps) {
     const { draft, editable, problems, saveError } = props;
     const fields = visibleFields(draft.template);
     const alerts = [...problems, ...(saveError ? [saveError] : [])];
     return (
          // On desktop the editor fills the window under the top bar; each column scrolls on its own
          <div className="flex min-h-0 flex-1 flex-col lg:h-[calc(100dvh-var(--topbar-h))] lg:flex-none lg:flex-row lg:overflow-hidden">
               <nav aria-label="Szablon" className="flex shrink-0 flex-col gap-2 border-b border-border-subtle p-4 md:px-6 lg:w-[232px] lg:overflow-y-auto lg:border-b-0 lg:border-r lg:py-5 lg:pr-4">
                    <p className="text-caption font-medium text-fg-muted">Szablon</p>
                    {TEMPLATE_CHOICES.map((choice) => {
                         const Icon = TEMPLATE_ICONS[choice.id];
                         const active = draft.template === choice.id;
                         return (
                              <button
                                   key={choice.id}
                                   type="button"
                                   aria-pressed={active}
                                   disabled={!editable}
                                   onClick={() => props.onTemplate(choice.id)}
                                   className={cn(
                                        'flex w-full items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left text-body text-fg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-default',
                                        active ? 'border-border-control bg-bg-active' : 'border-border bg-bg-raised enabled:hover:bg-bg-hover',
                                   )}
                              >
                                   <Icon aria-hidden className={cn('mt-0.5 size-4 shrink-0', active ? 'text-accent-text' : 'text-fg-subtle')} />
                                   <span className="min-w-0 flex-1">
                                        <span className="block font-medium">{choice.label}</span>
                                        <span className="block text-caption text-fg-muted">{choice.hint}</span>
                                   </span>
                              </button>
                         );
                    })}
               </nav>

               <div className="flex min-w-0 flex-1 flex-col gap-4 p-4 md:px-6 md:py-5 lg:overflow-y-auto">
                    <Field label="Lista" htmlFor="nl-list">
                         <Select id="nl-list" value={props.listId} disabled={!editable || props.lists.length < 2} onChange={(e) => props.onList(e.target.value)}>
                              {props.lists.map((list) => (
                                   <option key={list.id} value={list.id}>{list.label}</option>
                              ))}
                         </Select>
                    </Field>
                    <Field label="Odbiorcy" htmlFor="nl-audience" help="Tylko osoby, które potwierdziły zapis albo dały zgodę. Kto jest na liście i dał zgodę w kampanii, dostanie jeden mail.">
                         <Select id="nl-audience" value={props.audience} disabled={!editable} onChange={(e) => props.onAudience(e.target.value as NewsletterAudience)}>
                              {props.audiences.map((option) => (
                                   <option key={option.id} value={option.id}>{option.label}</option>
                              ))}
                         </Select>
                    </Field>
                    <Field label="Temat" htmlFor="nl-subject">
                         <Input id="nl-subject" value={draft.subject} disabled={!editable} invalid={editable && !draft.subject.trim()} onChange={(e) => props.onChange({ subject: e.target.value })} />
                    </Field>
                    <Field label="Tekst podglądu w skrzynce" htmlFor="nl-preheader" help="Krótkie zdanie widoczne obok tematu.">
                         <Input id="nl-preheader" value={draft.preheader} disabled={!editable} onChange={(e) => props.onChange({ preheader: e.target.value })} />
                    </Field>
                    <Field label="Treść" htmlFor="nl-body" help="**pogrubienie**, *kursywa*, - lista, [tekst](https://link). Pusta linia zaczyna nowy akapit.">
                         <Textarea id="nl-body" rows={7} value={draft.body} disabled={!editable} onChange={(e) => props.onChange({ body: e.target.value })} className="resize-y" />
                    </Field>
                    {fields.length > 0 ? (
                         <section aria-label="Elementy szablonu" className="rounded-lg border border-border bg-bg-raised">
                              <ul className="divide-y divide-border-subtle">
                                   {fields.map((field) => (
                                        <TemplateField key={field} field={field} {...props} />
                                   ))}
                              </ul>
                         </section>
                    ) : (
                         <p className="rounded-lg border border-border bg-bg-raised px-4 py-3 text-small text-fg-muted">Wybierz szablon, żeby dodać nagłówek, zdjęcie, listę i przycisk. Bez szablonu mail ma prostą ramkę z samą treścią.</p>
                    )}
                    {alerts.length > 0 && (
                         <ul role="alert" className="flex flex-col gap-1 text-small text-danger">
                              {alerts.map((text) => (
                                   <li key={text}>{text}</li>
                              ))}
                         </ul>
                    )}
                    <p className="text-caption text-fg-muted">Logo i kolory są z ustawień listy {props.brandName}. Wersja tekstowa, stopka i link wypisu dodają się same.</p>
               </div>

               <IssuePreviewPane {...props} />
          </div>
     );
}

/**
 * One template field: its name, what it holds and, when open, its editor.
 *
 * @param props - The view's props and the field of this row.
 */
function TemplateField({ field, draft, editable, openField, onOpenField, ...rest }: IssueEditorViewProps & { field: IssueFieldId }) {
     const summary = fieldSummary(field, draft.content);
     const open = editable && openField === field;
     return (
          <li data-field={field} className="flex flex-col gap-3 px-4 py-2.5">
               <div className="flex items-center gap-3">
                    <span className="w-24 shrink-0 text-small text-fg-muted">{FIELD_LABELS[field]}</span>
                    <span className={cn('min-w-0 flex-1 truncate text-small', summary ? 'text-fg' : 'text-fg-subtle')}>{summary || 'brak'}</span>
                    {editable && (
                         <Button variant="ghost" size="sm" aria-expanded={open} onClick={() => onOpenField(open ? null : field)}>
                              {open ? 'Gotowe' : summary ? 'Zmień' : 'Dodaj'}
                         </Button>
                    )}
               </div>
               {open && <FieldEditor field={field} draft={draft} uploading={rest.uploading} onContent={rest.onContent} onUpload={rest.onUpload} />}
          </li>
     );
}

/** What every field editor gets. */
interface FieldEditorProps {
     field: IssueFieldId;
     draft: IssueDraft;
     uploading: boolean;
     onContent: (change: Partial<DraftContent>) => void;
     onUpload: (file: File, alt: string) => void;
}

/**
 * Controls of one template field.
 *
 * @param props - Field, draft and the change handlers.
 */
function FieldEditor({ field, draft, uploading, onContent, onUpload }: FieldEditorProps) {
     const c = draft.content;
     switch (field) {
          case 'heading':
               return <LabelledInput label={draft.template === 'deadline' ? 'Duża data, np. 31 stycznia' : 'Nagłówek maila'} value={c.heading} onChange={(heading) => onContent({ heading })} />;
          case 'kicker':
               return <LabelledInput label="Krótka linia nad datą, np. Termin zgłoszeń" value={c.kicker} onChange={(kicker) => onContent({ kicker })} />;
          case 'closing':
               return (
                    <label className="flex flex-col gap-1.5 text-caption font-medium text-fg-muted">
                         Akapit pod listą
                         <Textarea rows={3} value={c.closing} onChange={(e) => onContent({ closing: e.target.value })} className="resize-y" />
                    </label>
               );
          case 'button':
               return (
                    <div className="grid gap-3 sm:grid-cols-2">
                         <LabelledInput label="Tekst przycisku" value={c.button.label} onChange={(label) => onContent({ button: { ...c.button, label } })} />
                         <LabelledInput label="Link" placeholder="https://" value={c.button.url} onChange={(url) => onContent({ button: { ...c.button, url } })} />
                    </div>
               );
          case 'signature':
               return (
                    <div className="grid gap-3 sm:grid-cols-2">
                         <LabelledInput label="Imię i nazwisko" value={c.signature.name} onChange={(name) => onContent({ signature: { ...c.signature, name } })} />
                         <LabelledInput label="Rola albo firma" value={c.signature.role} onChange={(role) => onContent({ signature: { ...c.signature, role } })} />
                    </div>
               );
          case 'rows':
               return <RowsEditor rows={c.rows} steps={draft.template === 'presentation'} onChange={(rows) => onContent({ rows })} />;
          case 'image':
               return <ImageEditor image={c.image} uploading={uploading} onAlt={(alt) => c.image && onContent({ image: { ...c.image, alt } })} onRemove={() => onContent({ image: null })} onUpload={onUpload} />;
     }
}

/**
 * A small labelled text input.
 *
 * @param props.label - Visible label.
 * @param props.value - Text.
 * @param props.placeholder - Example of the format, not a label.
 * @param props.onChange - Called with the new text.
 */
function LabelledInput({ label, value, placeholder, onChange }: { label: ReactNode; value: string; placeholder?: string; onChange: (value: string) => void }) {
     return (
          <label className="flex min-w-0 flex-col gap-1.5 text-caption font-medium text-fg-muted">
               {label}
               <Input size="sm" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
          </label>
     );
}

/**
 * Rows of the list: a title, a quieter second line and, outside numbered
 * steps, a short value on the right that can be marked.
 *
 * @param props.rows - Rows in the editor.
 * @param props.steps - The layout numbers the rows and shows no value on the right.
 * @param props.onChange - Called with all rows after a change.
 */
function RowsEditor({ rows, steps, onChange }: { rows: DraftRow[]; steps: boolean; onChange: (rows: DraftRow[]) => void }) {
     /** @param index - Row. @param change - Its changed parts. */
     const edit = (index: number, change: Partial<DraftRow>) => onChange(rows.map((row, i) => (i === index ? { ...row, ...change } : row)));
     return (
          <div className="flex flex-col gap-3">
               {rows.map((row, i) => (
                    <div key={i} className="flex flex-wrap items-end gap-2">
                         <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
                              <LabelledInput label={`Wiersz ${i + 1}`} value={row.title} onChange={(title) => edit(i, { title })} />
                              <LabelledInput label="Druga linia" value={row.note} onChange={(note) => edit(i, { note })} />
                              {!steps && (
                                   <>
                                        <LabelledInput label="Po prawej, np. data" value={row.aside} onChange={(aside) => edit(i, { aside })} />
                                        <label className="flex items-center gap-2 self-end pb-1.5 text-small text-fg-muted">
                                             <input type="checkbox" className="size-4 accent-accent" checked={row.alert} onChange={(e) => edit(i, { alert: e.target.checked })} />
                                             Wyróżnij wartość po prawej
                                        </label>
                                   </>
                              )}
                         </div>
                         <IconButton size="sm" aria-label={`Usuń wiersz ${i + 1}`} icon={<Trash2 />} onClick={() => onChange(rows.filter((_, at) => at !== i))} />
                    </div>
               ))}
               {rows.length < MAX_ROWS && (
                    <Button size="sm" leadingIcon={<Plus />} className="self-start" onClick={() => onChange([...rows, emptyRow()])}>
                         Dodaj wiersz
                    </Button>
               )}
          </div>
     );
}

/**
 * Picture of the issue: the current one with its description, and the upload
 * of a new one. A file is sent only together with a description.
 *
 * @param props.image - Current picture.
 * @param props.uploading - An upload is running.
 * @param props.onAlt - Changes the description of the current picture.
 * @param props.onRemove - Takes the picture out of the issue.
 * @param props.onUpload - Uploads a file with its description.
 */
function ImageEditor({ image, uploading, onAlt, onRemove, onUpload }: { image: DraftContent['image']; uploading: boolean; onAlt: (alt: string) => void; onRemove: () => void; onUpload: (file: File, alt: string) => void }) {
     const [file, setFile] = useState<File | null>(null);
     const [alt, setAlt] = useState('');
     return (
          <div className="flex flex-col gap-3">
               {image && (
                    <div className="flex flex-wrap items-end gap-3">
                         {/* eslint-disable-next-line @next/next/no-img-element -- an uploaded file of unknown size, shown as a thumbnail */}
                         <img src={image.url} alt="" className="h-16 w-24 rounded-md border border-border object-cover" />
                         <div className="min-w-0 flex-1">
                              <LabelledInput label="Opis obecnego zdjęcia" value={image.alt} onChange={onAlt} />
                         </div>
                         <Button size="sm" variant="danger" onClick={onRemove}>Usuń zdjęcie</Button>
                    </div>
               )}
               <div className="grid gap-3 sm:grid-cols-2">
                    <label className="flex min-w-0 flex-col gap-1.5 text-caption font-medium text-fg-muted">
                         {image ? 'Inne zdjęcie' : 'Plik'}
                         <input type="file" accept="image/png,image/jpeg" className="text-small text-fg file:mr-3 file:h-control-sm file:rounded-md file:border file:border-border file:bg-bg-raised file:px-2.5 file:text-small file:text-fg" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                    </label>
                    <LabelledInput label="Opis zdjęcia" value={alt} onChange={setAlt} />
               </div>
               <div className="flex flex-wrap items-center gap-3">
                    <Button size="sm" disabled={!file || !alt.trim() || uploading} onClick={() => file && onUpload(file, alt)}>
                         {uploading ? 'Wgrywam' : 'Wgraj zdjęcie'}
                    </Button>
                    <p className="min-w-0 flex-1 text-caption text-fg-subtle">PNG albo JPG, do 2 MB. Opis czytają osoby, które nie widzą zdjęć.</p>
               </div>
          </div>
     );
}

/**
 * Preview column: the mail as a phone shows it, the test button and the
 * way to the full-width preview. The frame is sandboxed, so nothing in the
 * mail can run a script or reach the app.
 *
 * @param props - The preview part of {@link IssueEditorViewProps}.
 */
function IssuePreviewPane({ preview, previewState, editable, canSend, testing, onSendTest, onFullPreview }: IssueEditorViewProps) {
     return (
          <aside aria-label="Podgląd" className="flex shrink-0 flex-col gap-4 border-t border-border-subtle bg-bg-surface p-4 md:px-6 md:py-5 lg:w-[400px] lg:overflow-y-auto lg:border-l lg:border-t-0">
               <p className="text-body font-medium text-fg">Podgląd w telefonie</p>
               <div className={cn('flex min-h-[520px] flex-1 flex-col overflow-hidden rounded-lg border border-border', preview ? 'bg-white' : 'bg-bg-raised')}>
                    {preview ? (
                         <iframe title="Podgląd maila" sandbox="" srcDoc={preview.html} className="min-h-[520px] w-full flex-1 bg-white" />
                    ) : (
                         <p className={cn('p-4 text-small', previewState === 'failed' ? 'text-danger' : 'text-fg-subtle')}>{previewState === 'failed' ? 'Nie udało się wczytać podglądu.' : 'Wczytuję podgląd…'}</p>
                    )}
               </div>
               <div className="flex flex-wrap gap-2">
                    {editable && canSend && (
                         <Button leadingIcon={<Send />} className="flex-1" disabled={testing} onClick={onSendTest}>
                              Wyślij test do siebie
                         </Button>
                    )}
                    <Button leadingIcon={<ExternalLink />} className="flex-1" disabled={!preview} onClick={onFullPreview}>
                         Pełny podgląd
                    </Button>
               </div>
          </aside>
     );
}
