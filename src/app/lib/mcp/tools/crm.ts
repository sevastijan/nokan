/**
 * CRM tools: finding companies and saving researched companies with their
 * contacts and a research note (NG-104). Workspace owners only, like the CRM
 * screens. Nothing here creates deals or sends messages.
 *
 * @module lib/mcp/tools/crm
 */

import { isValidNip, normalizeNip } from '@/lib/nip';
import { isEmail } from '@/server/newsletter/lists';
import type { CompanyContactInput } from '@/server/services/crmCompanyUpsert';
import { describe, list, num, obj, optional, str } from '../schema';
import { defineTool, McpToolError } from '../tool';

/** Rows returned by find_crm_companies when no limit is given. */
const DEFAULT_FIND_LIMIT = 20;
/** Most contacts accepted in one upsert_crm_company call. */
const MAX_CONTACTS = 20;
/** Host name such as `firma.pl`. */
const HOST_RE = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/**
 * Lower-cased e-mail address.
 *
 * @param value - Address as sent
 * @param label - Field name used in the error
 * @returns Normalised address
 * @throws McpToolError when it is not an e-mail address
 */
function toEmail(value: string, label: string): string {
     if (!isEmail(value)) throw new McpToolError(`${label}: nieprawidłowy adres e-mail.`);
     return value.toLowerCase();
}

/**
 * Bare host name of a website address.
 *
 * @param value - Domain or URL, e.g. "https://www.firma.pl/kontakt"
 * @returns Host without scheme, "www." and path, e.g. "firma.pl"
 * @throws McpToolError when no host name can be read
 */
function toDomain(value: string): string {
     const host = value
          .toLowerCase()
          .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
          .replace(/[/?#].*$/, '')
          .replace(/^www\./, '');
     if (!HOST_RE.test(host)) throw new McpToolError('domain: podaj domenę firmy, np. firma.pl.');
     return host;
}

/**
 * Validates one contact of an upsert.
 *
 * @param contact - Contact as sent
 * @param index - Position in `contacts`
 * @returns Contact with a normalised e-mail
 * @throws McpToolError when it has neither an e-mail nor a last name
 */
function toContact(contact: CompanyContactInput, index: number): CompanyContactInput {
     if (!contact.email && !contact.last_name) throw new McpToolError(`contacts[${index}]: podaj e-mail albo nazwisko.`);
     return { ...contact, email: contact.email === undefined ? undefined : toEmail(contact.email, `contacts[${index}].email`) };
}

/** Companies of the CRM by name fragment or NIP. */
export const findCrmCompanies = defineTool({
     name: 'find_crm_companies',
     title: 'Szukaj firm w CRM',
     description:
          'Szuka firm w CRM po NIP (w dowolnym zapisie, np. 737-209-33-32 albo PL7372093332) albo po fragmencie nazwy. Zwraca id, nazwę, NIP, domenę i liczbę kontaktów. Użyj, żeby sprawdzić, czy firma już jest w CRM. Tylko odczyt; dostęp mają właściciele przestrzeni roboczej.',
     kind: 'read',
     input: {
          query: describe(str({ min: 2, max: 200 }), 'NIP albo fragment nazwy firmy.'),
          limit: optional(describe(num({ min: 1, max: 50, int: true }), `Maksymalna liczba wyników (domyślnie ${DEFAULT_FIND_LIMIT}).`)),
     },
     run: async ({ query, limit }, ctx) => {
          const items = await ctx.repo.findCrmCompanies(query, limit ?? DEFAULT_FIND_LIMIT);
          if (!items.length) return { text: `Brak firm w CRM dla „${query}”.`, data: { items } };
          const lines = items.map((c) => `- ${c.name} | NIP: ${c.nip ?? 'brak'} | domena: ${c.domain ?? 'brak'} | kontakty: ${c.contact_count} | id: ${c.id}`);
          return { text: `Firmy w CRM (${items.length}):\n${lines.join('\n')}`, data: { items } };
     },
});

/** Saves a researched company by NIP, with contacts and a research note. */
export const upsertCrmCompany = defineTool({
     name: 'upsert_crm_company',
     title: 'Zapisz firmę w CRM',
     description:
          'Zapisuje firmę w CRM po NIP. Gdy firma z tym NIP już istnieje, aktualizuje podane pola i dopisuje notatkę zamiast tworzyć duplikat. Opcjonalnie dodaje kontakty (bez duplikatów po e-mailu w tej firmie; istniejącemu kontaktowi uzupełnia tylko puste pola) i zapisuje research_note jako notatkę w historii firmy. Żeby firmę dało się wybrać w Outreach (zakładka Odbiorcy), podaj co najmniej jeden kontakt z e-mailem; może to być ogólny adres firmy bez imienia i nazwiska. Nowy kontakt ma zgodę marketingową "none". Nie tworzy szans sprzedaży i nie wysyła powiadomień. Dostęp mają właściciele przestrzeni roboczej.',
     kind: 'write',
     input: {
          nip: describe(str({ min: 10, max: 20 }), 'NIP firmy (10 cyfr, dozwolone myślniki, spacje i prefiks PL); sprawdzana jest suma kontrolna.'),
          name: describe(str({ max: 200 }), 'Nazwa firmy.'),
          address: optional(describe(str({ max: 500 }), 'Adres siedziby.')),
          domain: optional(describe(str({ max: 255 }), 'Domena strony firmy, np. firma.pl (adres URL zostanie skrócony do domeny).')),
          phone: optional(describe(str({ max: 50 }), 'Telefon firmy.')),
          email: optional(describe(str({ max: 254 }), 'Ogólny e-mail firmy. Sam nie tworzy odbiorcy w Outreach; do tego służy contacts.')),
          industry: optional(describe(str({ max: 100 }), 'Branża, np. HVAC.')),
          notes: optional(describe(str({ max: 5000 }), 'Notatka o firmie; dopisywana do istniejących notatek, jeśli jeszcze jej tam nie ma.')),
          research_note: optional(describe(str({ max: 10_000 }), 'Wynik researchu; każdy zapis dodaje nową notatkę w historii firmy.')),
          contacts: optional(
               describe(
                    list(
                         obj({
                              first_name: optional(str({ max: 100 })),
                              last_name: optional(str({ max: 100 })),
                              email: optional(str({ max: 254 })),
                              phone: optional(str({ max: 50 })),
                              position: optional(str({ max: 150 })),
                         }),
                         { max: MAX_CONTACTS },
                    ),
                    `Kontakty w firmie (maksymalnie ${MAX_CONTACTS}); każdy z e-mailem albo nazwiskiem.`,
               ),
          ),
     },
     run: async ({ nip, domain, email, research_note, contacts, ...rest }, ctx) => {
          const digits = normalizeNip(nip);
          if (!isValidNip(digits)) throw new McpToolError('nip: nieprawidłowy NIP (10 cyfr i poprawna suma kontrolna).');
          const result = await ctx.repo.upsertCrmCompany({
               ...rest,
               nip: digits,
               domain: domain === undefined ? undefined : toDomain(domain),
               email: email === undefined ? undefined : toEmail(email, 'email'),
               researchNote: research_note,
               contacts: contacts?.map(toContact),
          });
          const added = result.contacts.filter((c) => c.created).length;
          const parts = [
               `${result.created ? 'Dodano firmę' : 'Zaktualizowano firmę'} „${result.company.name}” (NIP ${result.company.nip}, id ${result.company.id}).`,
               result.contacts.length ? `Kontakty: ${added} nowych, ${result.contacts.length - added} już istniało.` : '',
               result.note_id ? 'Zapisano notatkę z researchu.' : '',
          ];
          return { text: parts.filter(Boolean).join(' '), data: { ...result } };
     },
});
