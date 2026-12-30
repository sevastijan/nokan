/**
 * Recipient list logic of a campaign: which fields a recipient still needs,
 * the filters with their counts, search and paging. No I/O, so it is unit tested.
 *
 * @module app/components/Outreach/recipientFields
 */

import type { OutreachEnrollment, OutreachStep } from '@/app/types/outreachTypes';
import { CONTACT_VARIABLES, contactVariables, renderTemplate, templateVariables } from '@/server/outreach/template';

/** Rows on one page of the recipient table. */
export const PAGE_SIZE = 14;

/** Filter of the recipient table. */
export type RecipientFilter = 'all' | 'missing' | 'blocked';

/** Subject and body of a mail, the only parts that hold fields. */
export type MailText = Pick<OutreachStep, 'subject' | 'body'>;

/** Recipient with what the filters need, computed once per list. */
export interface AnnotatedRecipient {
     row: OutreachEnrollment;
     /** Fields used in the mails that are empty for this recipient. */
     missing: string[];
     /** Gets no mail: refused, unsubscribed or bounced. */
     blocked: boolean;
}

/** A custom field of the campaign. */
export interface CampaignField {
     name: string;
     /** Whether any mail of the campaign uses it. */
     used: boolean;
}

/** One input of the recipient form. */
export interface RecipientFormField {
     name: string;
     label: string;
     /** Value stored on the recipient, empty when it has none. */
     value: string;
     /** Whether any mail of the campaign uses the field. */
     used: boolean;
     /** Used in a mail and empty for this recipient. */
     missing: boolean;
}

/** One page of a list. */
export interface Page<T> {
     items: T[];
     /** Zero-based page, clamped to the range. */
     page: number;
     pages: number;
     /** One-based position of the first and last item, 0 for an empty list. */
     from: number;
     to: number;
     total: number;
}

/** Polish labels of the fields every contact has. */
const CONTACT_FIELD_LABELS: Record<(typeof CONTACT_VARIABLES)[number], string> = {
     first_name: 'Imię',
     last_name: 'Nazwisko',
     full_name: 'Imię i nazwisko',
     company: 'Firma',
     position: 'Stanowisko',
     email: 'E-mail',
};

/**
 * Fields used in the campaign's mails that are empty for a recipient. A field
 * with a default in the mail (`{{first_name|Państwo}}`) is never missing, and a
 * field no mail uses does not count.
 *
 * @param steps - Mails of the campaign.
 * @param row - Recipient.
 * @returns Names of the fields to fill in, in the order the mails use them.
 */
export function missingFields(steps: MailText[], row: OutreachEnrollment): string[] {
     const vars = contactVariables(row.contact, row.variables);
     const missing = new Set<string>();
     for (const step of steps) {
          for (const name of renderTemplate(step.subject, vars).missing) missing.add(name);
          for (const name of renderTemplate(step.body, vars).missing) missing.add(name);
     }
     return [...missing];
}

/**
 * @param row - Recipient.
 * @returns Whether the recipient gets no mail (refused, unsubscribed or bounced).
 */
export function isBlocked(row: OutreachEnrollment): boolean {
     return row.contact.consent_status === 'refused' || row.status === 'unsubscribed' || row.status === 'bounced';
}

/**
 * Computes the filter data of every recipient once.
 *
 * @param steps - Mails of the campaign.
 * @param rows - Recipients.
 * @returns Recipients with their missing fields and blocked flag.
 */
export function annotateRecipients(steps: MailText[], rows: OutreachEnrollment[]): AnnotatedRecipient[] {
     return rows.map((row) => ({ row, missing: missingFields(steps, row), blocked: isBlocked(row) }));
}

/**
 * @param rows - Annotated recipients.
 * @returns Number of recipients under each filter.
 */
export function filterCounts(rows: AnnotatedRecipient[]): Record<RecipientFilter, number> {
     return { all: rows.length, missing: rows.filter((r) => r.missing.length > 0).length, blocked: rows.filter((r) => r.blocked).length };
}

/**
 * Applies a filter and a search phrase.
 *
 * @param rows - Annotated recipients.
 * @param filter - Chosen filter.
 * @param query - Phrase matched against company, person and e-mail.
 * @returns Matching recipients in the original order.
 */
export function filterRecipients(rows: AnnotatedRecipient[], filter: RecipientFilter, query: string): AnnotatedRecipient[] {
     const phrase = query.trim().toLowerCase();
     return rows.filter((r) => {
          if (filter === 'missing' && r.missing.length === 0) return false;
          if (filter === 'blocked' && !r.blocked) return false;
          if (!phrase) return true;
          const { contact } = r.row;
          return [contact.company.name, contact.first_name, contact.last_name, contact.email ?? ''].some((text) => text.toLowerCase().includes(phrase));
     });
}

/**
 * Custom fields of a campaign: the ones its mails use first, then the ones
 * recipients carry without any mail using them.
 *
 * @param steps - Mails of the campaign.
 * @param rows - Recipients.
 * @returns Unique fields without the built-in contact fields.
 */
export function campaignFields(steps: MailText[], rows: OutreachEnrollment[]): CampaignField[] {
     const builtIn = new Set<string>(CONTACT_VARIABLES);
     const used = new Set<string>();
     for (const step of steps) for (const name of [...templateVariables(step.subject), ...templateVariables(step.body)]) if (!builtIn.has(name)) used.add(name);
     const carried = new Set<string>();
     for (const row of rows) for (const name of Object.keys(row.variables)) if (!used.has(name) && !builtIn.has(name)) carried.add(name);
     return [...[...used].map((name) => ({ name, used: true })), ...[...carried].map((name) => ({ name, used: false }))];
}

/**
 * @param name - Field name as written in a mail, e.g. `link_utm`.
 * @returns Label for the form and the table header.
 */
export function fieldLabel(name: string): string {
     const known = (CONTACT_FIELD_LABELS as Record<string, string | undefined>)[name];
     if (known) return known;
     const words = name.replace(/_+/g, ' ').trim();
     return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Inputs of the recipient form: every custom field of the campaign, then the
 * contact fields this recipient overrides or still has to fill in.
 *
 * @param fields - Custom fields of the campaign.
 * @param recipient - Recipient with its missing fields.
 * @returns Inputs in display order.
 */
export function recipientFormFields(fields: CampaignField[], recipient: AnnotatedRecipient): RecipientFormField[] {
     const { row, missing } = recipient;
     const custom = new Set(fields.map((f) => f.name));
     const contactFields = CONTACT_VARIABLES.filter((name) => !custom.has(name) && (missing.includes(name) || name in row.variables));
     return [...fields, ...contactFields.map((name) => ({ name, used: true }))].map((f) => ({
          name: f.name,
          label: fieldLabel(f.name),
          value: row.variables[f.name] ?? '',
          used: f.used,
          missing: missing.includes(f.name),
     }));
}

/**
 * @param row - Recipient.
 * @returns First and last name, or an empty string when the contact has none.
 */
export function personName(row: OutreachEnrollment): string {
     return [row.contact.first_name, row.contact.last_name].filter(Boolean).join(' ');
}

/**
 * Cuts one page out of a list.
 *
 * @param rows - Whole list.
 * @param page - Zero-based page; out-of-range values are clamped.
 * @param size - Rows per page.
 * @returns The page with its position in the list.
 */
export function pageOf<T>(rows: T[], page: number, size: number = PAGE_SIZE): Page<T> {
     const pages = Math.max(1, Math.ceil(rows.length / size));
     const current = Math.min(Math.max(0, Math.trunc(page) || 0), pages - 1);
     const items = rows.slice(current * size, (current + 1) * size);
     return { items, page: current, pages, from: items.length ? current * size + 1 : 0, to: current * size + items.length, total: rows.length };
}

/**
 * Custom fields of a recipient after one edit. The caller keeps the result and
 * passes it to the next edit, so edits made before the list reloads add up
 * instead of overwriting each other.
 *
 * @param variables - Fields before the edit.
 * @param name - Edited field.
 * @param value - New value; empty removes the field.
 * @returns New object, the input is left untouched.
 */
export function withField(variables: Record<string, string>, name: string, value: string): Record<string, string> {
     const next = { ...variables };
     if (value) next[name] = value;
     else delete next[name];
     return next;
}
