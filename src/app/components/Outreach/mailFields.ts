/**
 * Fields of a campaign mail as the editor shows them.
 *
 * The database keeps `{{field|value when empty}}`. The editor shows the field
 * as `[label]` and keeps the "when empty" value in a small table next to the
 * mail, one value per field. {@link toEditor} and {@link toStored} convert
 * between the two without losing anything: a field the table cannot express
 * (a second, different default of the same field) stays written as `{{...}}`.
 * No I/O, so it is unit tested.
 *
 * @module app/components/Outreach/mailFields
 */

import type { OutreachStep } from '@/app/types/outreachTypes';
import { CONTACT_VARIABLES } from '@/server/outreach/template';
import { fieldLabel, type MailText } from './recipientFields';

/** A mail in the editor. */
export interface MailDraft {
     /** Subject with `[label]` fields. */
     subject: string;
     /** Body with `[label]` fields. */
     body: string;
     /** "When the field is empty" value per field name. */
     fallbacks: Record<string, string>;
     /**
      * The stored mail already had `[label]` as plain text, so the editor shows
      * and saves it exactly as stored, with `{{field}}`.
      */
     raw: boolean;
}

/** A mail of the campaign in the editor, with its timing. */
export type StepDraft = MailDraft & Pick<OutreachStep, 'delay_days' | 'mode'>;

/** A field offered by the "insert field" buttons. */
export interface FieldChoice {
     name: string;
     label: string;
}

/** What is wrong with a mail, per control. */
export interface DraftProblems {
     subject?: string;
     body?: string;
     delay?: string;
}

const STORED_TOKEN = /\{\{\s*([a-zA-Z_][\w]*)\s*(?:\|([^}]*))?\}\}/g;
const EDITOR_TOKEN = /\[([^[\]\n|]{1,60})\]/g;
const BUILT_IN = new Set<string>(CONTACT_VARIABLES);
/** Editor label of a built-in field, e.g. `firma`, to its name. */
const BUILT_IN_BY_LABEL = new Map<string, string>(CONTACT_VARIABLES.map((name) => [fieldLabel(name).toLowerCase(), name]));
/** Custom fields shown as buttons; the others go under "Więcej". */
const CUSTOM_BUTTONS = 2;

/**
 * @param name - Field name.
 * @returns What the editor shows inside the brackets, or null when the field
 *          cannot be shown as a label (a custom field named like a built-in label).
 */
function editorLabel(name: string): string | null {
     if (BUILT_IN.has(name)) return fieldLabel(name).toLowerCase();
     return BUILT_IN_BY_LABEL.has(name.toLowerCase()) ? null : name;
}

/**
 * @param inner - Text between square brackets.
 * @param known - Custom fields of the campaign.
 * @returns The field it names, or null when it is plain text.
 */
function fieldOfLabel(inner: string, known: ReadonlySet<string>): string | null {
     const label = inner.trim();
     return BUILT_IN_BY_LABEL.get(label.toLowerCase()) ?? (known.has(label) ? label : null);
}

/**
 * @param text - Stored text.
 * @returns Its fields in order, with the default when one is written.
 */
function storedTokens(text: string): Array<{ name: string; fallback: string | undefined }> {
     return [...text.matchAll(STORED_TOKEN)].map((m) => ({ name: m[1], fallback: m[2] }));
}

/**
 * Converts a stored mail to what the editor shows.
 *
 * @param mail - Subject and body with `{{field|default}}`.
 * @param known - Custom fields of the campaign (from its mails and recipients).
 * @returns Editor draft; `raw` when the mail cannot be shown with labels.
 */
export function toEditor(mail: MailText, known: readonly string[]): MailDraft {
     const tokens = [...storedTokens(mail.subject), ...storedTokens(mail.body)];
     const names = new Set([...known, ...tokens.map((t) => t.name)]);
     const literal = (text: string) => [...text.matchAll(EDITOR_TOKEN)].some((m) => fieldOfLabel(m[1], names) !== null);
     if (literal(mail.subject) || literal(mail.body)) return { subject: mail.subject, body: mail.body, fallbacks: {}, raw: true };

     const fallbacks: Record<string, string> = {};
     for (const { name, fallback } of tokens) {
          const value = fallback?.trim();
          if (value && !(name in fallbacks) && editorLabel(name) !== null) fallbacks[name] = value;
     }
     const show = (text: string) =>
          text.replace(STORED_TOKEN, (token, name: string, fallback: string | undefined) => {
               const label = editorLabel(name);
               if (label === null) return token;
               const fitsTable = fallback === undefined ? !(name in fallbacks) : fallback.trim() !== '' && fallback.trim() === fallbacks[name];
               return fitsTable ? `[${label}]` : token;
          });
     return { subject: show(mail.subject), body: show(mail.body), fallbacks, raw: false };
}

/**
 * Converts an editor draft to what the database keeps.
 *
 * @param draft - Mail in the editor.
 * @param known - Custom fields of the campaign.
 * @returns Subject and body with `{{field}}` or `{{field|value when empty}}`.
 */
export function toStored(draft: MailDraft, known: readonly string[]): MailText {
     if (draft.raw) return { subject: draft.subject, body: draft.body };
     const names = new Set(known);
     const store = (text: string) =>
          text.replace(EDITOR_TOKEN, (token, inner: string) => {
               const name = fieldOfLabel(inner, names);
               if (name === null) return token;
               // Curly brackets would end the stored field early and reach recipients as text
               const fallback = draft.fallbacks[name]?.replace(/[{}\r\n]/g, '').trim();
               return fallback ? `{{${name}|${fallback}}}` : `{{${name}}}`;
          });
     return { subject: store(draft.subject), body: store(draft.body) };
}

/**
 * @param name - Field to insert.
 * @param draft - Mail it goes into.
 * @returns Text to insert: `[label]`, or `{{name}}` where labels are not used.
 */
export function fieldToken(name: string, draft: Pick<MailDraft, 'raw'>): string {
     const label = draft.raw ? null : editorLabel(name);
     return label === null ? `{{${name}}}` : `[${label}]`;
}

/**
 * Puts text where the cursor is, replacing the selection.
 *
 * @param text - Current value of the control.
 * @param start - Selection start; out-of-range values are clamped.
 * @param end - Selection end.
 * @param insert - Text to put in.
 * @returns New value and where the cursor goes (right after the inserted text).
 */
export function insertAtCursor(text: string, start: number, end: number, insert: string): { text: string; caret: number } {
     const from = Math.min(Math.max(0, start), text.length);
     const to = Math.min(Math.max(from, end), text.length);
     return { text: text.slice(0, from) + insert + text.slice(to), caret: from + insert.length };
}

/**
 * Fields a mail shows as labels, for the "when empty" table.
 *
 * @param draft - Mail in the editor.
 * @param known - Custom fields of the campaign.
 * @returns Unique field names in the order they appear, subject first.
 */
export function draftFields(draft: MailDraft, known: readonly string[]): string[] {
     if (draft.raw) return [];
     const names = new Set(known);
     const found = new Set<string>();
     for (const text of [draft.subject, draft.body]) {
          for (const m of text.matchAll(EDITOR_TOKEN)) {
               const name = fieldOfLabel(m[1], names);
               if (name !== null) found.add(name);
          }
     }
     return [...found];
}

/**
 * Splits the fields into buttons and the "more" menu: the company, the first
 * custom fields of the campaign and the first name are one click away.
 *
 * @param custom - Custom fields of the campaign, the ones its mails use first.
 * @returns Buttons and the entries of "Więcej".
 */
export function fieldChoices(custom: readonly string[]): { buttons: FieldChoice[]; more: FieldChoice[] } {
     const choice = (name: string): FieldChoice => ({ name, label: fieldLabel(name) });
     // A column of the imported list named like a built-in field ("firma") would show the same button twice
     const own = custom.filter((name) => editorLabel(name) === name);
     return {
          buttons: ['company', ...own.slice(0, CUSTOM_BUTTONS), 'first_name'].map(choice),
          more: [...own.slice(CUSTOM_BUTTONS), 'last_name', 'full_name', 'position', 'email'].map(choice),
     };
}

/**
 * Checks one mail the way the server will, so nothing invalid is sent.
 *
 * @param step - Mail in the editor.
 * @param position - Its place in the campaign (0 for the first mail).
 * @returns A sentence per control that needs fixing; empty when the mail is fine.
 */
export function draftProblems(step: Pick<StepDraft, 'subject' | 'body' | 'delay_days'>, position: number): DraftProblems {
     const problems: DraftProblems = {};
     if (!step.subject.trim()) problems.subject = 'Podaj temat';
     if (!step.body.trim()) problems.body = 'Podaj treść';
     if (position > 0 && !(Number.isInteger(step.delay_days) && step.delay_days >= 1 && step.delay_days <= 60)) problems.delay = 'Od 1 do 60 dni roboczych';
     return problems;
}

/**
 * Converts every mail of the editor to the shape the server saves.
 *
 * @param drafts - Mails in the editor, in order.
 * @param known - Custom fields of the campaign.
 * @returns Steps with positions, or null when some mail still has a problem.
 */
export function toSteps(drafts: StepDraft[], known: readonly string[]): OutreachStep[] | null {
     if (drafts.some((d, i) => Object.keys(draftProblems(d, i)).length > 0)) return null;
     return drafts.map((d, position) => ({ position, delay_days: position === 0 ? 0 : d.delay_days, mode: position === 0 ? 'new_thread' : d.mode, ...toStored(d, known) }));
}

/**
 * @param steps - Saved mails of a campaign.
 * @param known - Custom fields of the campaign.
 * @returns Editor drafts; one empty mail for a campaign without any.
 */
export function fromSteps(steps: OutreachStep[], known: readonly string[]): StepDraft[] {
     if (steps.length === 0) return [{ subject: '', body: '', fallbacks: {}, raw: false, delay_days: 0, mode: 'new_thread' }];
     return steps.map((s) => ({ ...toEditor(s, known), delay_days: s.delay_days, mode: s.mode }));
}
