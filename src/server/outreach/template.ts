/**
 * Mail merge for outreach: `{{variable}}` and `{{variable|fallback}}` in subjects
 * and bodies, plus the parts every e-mail ends with (signature, legal footer,
 * privacy note and unsubscribe line).
 *
 * @module server/outreach/template
 */

/** Values available to a template, by name. */
export type TemplateVars = Record<string, string | null | undefined>;

const TOKEN = /\{\{\s*([a-zA-Z_][\w]*)\s*(?:\|([^}]*))?\}\}/g;

/** Variables every contact has; other names come from the enrollment. */
export const CONTACT_VARIABLES = ['first_name', 'last_name', 'full_name', 'company', 'position', 'email'] as const;

/**
 * Fills a template.
 *
 * @param template - Text with {{tokens}}.
 * @param vars - Values.
 * @returns The text and the names that had neither a value nor a fallback.
 */
export function renderTemplate(template: string, vars: TemplateVars): { text: string; missing: string[] } {
     const missing = new Set<string>();
     const text = template.replace(TOKEN, (_m, name: string, fallback: string | undefined) => {
          const value = vars[name];
          if (value !== undefined && value !== null && String(value).trim() !== '') return String(value);
          if (fallback !== undefined) return fallback.trim();
          missing.add(name);
          return '';
     });
     return { text, missing: [...missing] };
}

/**
 * Names used in a template.
 *
 * @param template - Text with {{tokens}}.
 * @returns Unique variable names.
 */
export function templateVariables(template: string): string[] {
     return [...new Set([...template.matchAll(TOKEN)].map((m) => m[1]))];
}

/** Contact fields used for variables. */
export interface ContactLike {
     first_name: string;
     last_name: string;
     email: string | null;
     position: string | null;
     company?: { name: string } | null;
}

/**
 * Variables of a contact merged with the enrollment's own (those win).
 *
 * @param contact - CRM contact with its company.
 * @param extra - Enrollment variables, e.g. a UTM link.
 * @returns Template variables.
 */
export function contactVariables(contact: ContactLike, extra: Record<string, unknown> = {}): TemplateVars {
     const base: TemplateVars = {
          first_name: contact.first_name,
          last_name: contact.last_name,
          full_name: `${contact.first_name} ${contact.last_name}`.trim(),
          company: contact.company?.name ?? null,
          position: contact.position,
          email: contact.email,
     };
     for (const [k, v] of Object.entries(extra)) if (v !== null && v !== undefined) base[k] = String(v);
     return base;
}

/** Parts appended under the body. */
export interface MailFooter {
     signature?: string | null;
     legalFooter?: string | null;
     privacyUrl?: string | null;
     unsubscribeUrl?: string | null;
}

/**
 * Adds signature, legal footer, the privacy note (art. 14 GDPR) and the
 * unsubscribe line to a body.
 *
 * @param body - Rendered body.
 * @param footer - Footer parts.
 * @returns Full plain-text e-mail body.
 */
export function composeBody(body: string, footer: MailFooter): string {
     const parts = [body.trim()];
     if (footer.signature?.trim()) parts.push(footer.signature.trim());
     const small: string[] = [];
     if (footer.legalFooter?.trim()) small.push(footer.legalFooter.trim());
     if (footer.privacyUrl) small.push(`Informacja o przetwarzaniu danych: ${footer.privacyUrl}`);
     if (footer.unsubscribeUrl) small.push(`Nie chcesz więcej wiadomości? ${footer.unsubscribeUrl}`);
     if (small.length) parts.push(`--\n${small.join('\n')}`);
     return parts.join('\n\n');
}
