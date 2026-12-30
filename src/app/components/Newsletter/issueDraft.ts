/**
 * A newsletter issue as it is edited: the templates to pick from, the fields
 * each one shows, the form of the draft and what is sent to the server. Pure,
 * so the rules of the editor are unit tested without React.
 *
 * @module app/components/Newsletter/issueDraft
 */

import type { NewsletterIssue, NewsletterIssueContent, NewsletterIssueDraft, NewsletterIssueStatus, NewsletterTemplateId } from '@/app/types/newsletterTypes';
import { readIssueContent } from '@/lib/newsletterIssueContent';

/** A field a template lays out around the body. */
export type IssueFieldId = 'heading' | 'kicker' | 'image' | 'rows' | 'closing' | 'button' | 'signature';

/** One template in the picker. */
export interface TemplateChoice {
     id: NewsletterTemplateId;
     /** Name, the same as in the server's registry. */
     label: string;
     /** One line that says what the layout holds. */
     hint: string;
     /** Fields the layout renders, in the order of the editor. */
     fields: IssueFieldId[];
}

/**
 * The four layouts. The fields mirror what the server templates render;
 * tests/outreach/newsletter-editor-fields.test.ts fails when the two drift apart.
 */
export const TEMPLATE_CHOICES: TemplateChoice[] = [
     { id: 'feature', label: 'Jedna funkcja', hint: 'Nagłówek, zdjęcie, krótka lista', fields: ['heading', 'image', 'rows', 'closing', 'button'] },
     { id: 'deadline', label: 'Termin', hint: 'Duża data i co przygotować', fields: ['kicker', 'heading', 'rows', 'closing', 'button'] },
     { id: 'reminder', label: 'Przypomnienie', hint: 'Sam tekst i lista', fields: ['heading', 'rows', 'closing', 'button'] },
     { id: 'presentation', label: 'Prezentacja', hint: 'Kroki i podpis', fields: ['heading', 'image', 'rows', 'closing', 'button', 'signature'] },
];

/** Names of the fields, the same words the server uses in its problems. */
export const FIELD_LABELS: Record<IssueFieldId, string> = {
     heading: 'Nagłówek',
     kicker: 'Nadtytuł',
     image: 'Zdjęcie',
     rows: 'Lista',
     closing: 'Tekst po liście',
     button: 'Przycisk',
     signature: 'Podpis',
};

/** One row of the list while it is edited: every part is a text, also when empty. */
export interface DraftRow {
     title: string;
     note: string;
     aside: string;
     alert: boolean;
}

/** Template fields while they are edited: every field is present, empty when unused. */
export interface DraftContent {
     heading: string;
     kicker: string;
     /** The editor sets it only from an upload; the server itself takes any https PNG or JPG address. */
     image: { url: string; alt: string } | null;
     rows: DraftRow[];
     closing: string;
     button: { label: string; url: string };
     signature: { name: string; role: string };
}

/** Everything the editor of one issue holds. */
export interface IssueDraft {
     subject: string;
     preheader: string;
     body: string;
     /** Chosen layout; null keeps the plain frame. */
     template: NewsletterTemplateId | null;
     /** Fields of all layouts: changing the layout hides some, it never clears them. */
     content: DraftContent;
}

/** Most rows the list takes (the server's limit). */
export const MAX_ROWS = 12;

/** @returns A list row with nothing typed. */
export function emptyRow(): DraftRow {
     return { title: '', note: '', aside: '', alert: false };
}

/**
 * @param issue - Issue as the server returns it.
 * @returns Its draft for the editor.
 */
export function fromIssue(issue: Pick<NewsletterIssue, 'subject' | 'preheader' | 'body' | 'template' | 'content'>): IssueDraft {
     const c = issue.content ?? {};
     return {
          subject: issue.subject,
          preheader: issue.preheader ?? '',
          body: issue.body,
          template: issue.template,
          content: {
               heading: c.heading ?? '',
               kicker: c.kicker ?? '',
               image: c.image ? { ...c.image } : null,
               rows: (c.rows ?? []).map((r) => ({ title: r.title, note: r.note ?? '', aside: r.aside ?? '', alert: r.alert === true })),
               closing: c.closing ?? '',
               button: { label: c.button?.label ?? '', url: c.button?.url ?? '' },
               signature: { name: c.signature?.name ?? '', role: c.signature?.role ?? '' },
          },
     };
}

/**
 * @param content - Fields in the editor.
 * @returns The fields as they are stored: nothing for an empty field, rows without any text dropped.
 */
function toStoredContent(content: DraftContent): NewsletterIssueContent {
     const out: NewsletterIssueContent = {};
     const heading = content.heading.trim();
     const kicker = content.kicker.trim();
     const closing = content.closing.trim();
     if (heading) out.heading = heading;
     if (kicker) out.kicker = kicker;
     if (content.image) out.image = { url: content.image.url, alt: content.image.alt.trim() };
     const rows = content.rows
          .map((r) => ({ title: r.title.trim(), note: r.note.trim(), aside: r.aside.trim(), alert: r.alert }))
          .filter((r) => r.title || r.note || r.aside)
          .map((r) => ({ title: r.title, ...(r.note ? { note: r.note } : {}), ...(r.aside ? { aside: r.aside } : {}), ...(r.alert ? { alert: true } : {}) }));
     if (rows.length) out.rows = rows;
     if (closing) out.closing = closing;
     const button = { label: content.button.label.trim(), url: content.button.url.trim() };
     if (button.label || button.url) out.button = button;
     const signature = { name: content.signature.name.trim(), role: content.signature.role.trim() };
     if (signature.name) out.signature = signature.role ? signature : { name: signature.name };
     return out;
}

/**
 * @param draft - Draft in the editor.
 * @returns What a save and the preview send: every editable field of the issue.
 */
export function toInput(draft: IssueDraft): Required<NewsletterIssueDraft> {
     return { subject: draft.subject.trim(), preheader: draft.preheader.trim(), body: draft.body, template: draft.template, content: toStoredContent(draft.content) };
}

/**
 * Why the draft cannot be saved yet, checked with the server's own rules so
 * a half-typed field never costs a refused save.
 *
 * @param draft - Draft in the editor.
 * @returns Problems in Polish, each starting with the name of its field; empty when the draft can be saved.
 */
export function draftProblems(draft: IssueDraft): string[] {
     const problems = draft.subject.trim() ? [] : ['Temat: podaj temat wydania'];
     return [...problems, ...readIssueContent(toStoredContent(draft.content)).problems];
}

/**
 * @param template - Chosen layout.
 * @returns Fields the editor shows for it; none without a layout.
 */
export function visibleFields(template: NewsletterTemplateId | null): IssueFieldId[] {
     return TEMPLATE_CHOICES.find((t) => t.id === template)?.fields ?? [];
}

/**
 * Picks a layout. Fields stay as they are, so going there and back loses
 * nothing; picking the active layout again goes back to the plain frame.
 *
 * @param draft - Draft in the editor.
 * @param id - Layout that was clicked.
 * @returns The draft with the new layout.
 */
export function withTemplate(draft: IssueDraft, id: NewsletterTemplateId): IssueDraft {
     return { ...draft, template: draft.template === id ? null : id };
}

/**
 * @param n - Count.
 * @param one - Form for 1.
 * @param few - Form for 2-4 (not 12-14).
 * @param many - Form for the rest.
 * @returns The count with the right Polish form.
 */
function plural(n: number, one: string, few: string, many: string): string {
     const form = n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many;
     return `${n} ${form}`;
}

/**
 * @param field - Field.
 * @param content - Fields in the editor.
 * @returns One line that says what the field holds; empty when it holds nothing.
 */
export function fieldSummary(field: IssueFieldId, content: DraftContent): string {
     switch (field) {
          case 'heading':
          case 'kicker':
          case 'closing':
               return content[field].trim();
          case 'image':
               return content.image ? content.image.alt.trim() || 'zdjęcie bez opisu' : '';
          case 'rows': {
               const titles = content.rows.map((r) => r.title.trim()).filter(Boolean);
               return titles.length ? `${plural(titles.length, 'wiersz', 'wiersze', 'wierszy')}: ${titles.join(', ')}` : '';
          }
          case 'button':
               return content.button.label.trim() || content.button.url.trim();
          case 'signature':
               return [content.signature.name.trim(), content.signature.role.trim()].filter(Boolean).join(', ');
     }
}

/**
 * @param list - List with its subscriber counts.
 * @returns Option text such as "Newsletter FrostBase, 24 osoby".
 */
export function listOptionLabel(list: { name: string; counts: { subscribed: number } }): string {
     return `${list.name}, ${plural(list.counts.subscribed, 'osoba', 'osoby', 'osób')}`;
}

/**
 * @param subject - Subject of the issue.
 * @param recipients - People the issue would go to now.
 * @param listName - Their list.
 * @returns The question's body shown before sending.
 */
export function sendConfirmation(subject: string, recipients: number, listName: string): string {
     return `"${subject}" trafi do ${recipients} ${recipients === 1 ? 'osoby' : 'osób'} z listy ${listName}. Wysłanego wydania nie da się cofnąć ani zmienić.`;
}

/** The one main button of the issue view. */
export interface IssuePrimaryAction {
     kind: 'send' | 'resume';
     label: string;
}

/**
 * @param status - Status of the issue.
 * @param canSend - Whether the caller is a sender or admin of the space.
 * @returns The main button: sending a draft, resuming a failed issue, or none (also for anyone below sender).
 */
export function issuePrimaryAction(status: NewsletterIssueStatus, canSend: boolean): IssuePrimaryAction | null {
     if (!canSend) return null;
     if (status === 'draft') return { kind: 'send', label: 'Wyślij' };
     if (status === 'failed') return { kind: 'resume', label: 'Wznów wysyłkę' };
     return null;
}
