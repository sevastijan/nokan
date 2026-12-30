/**
 * Pure rules of the automatic lead messages: filling templates, phone numbers, the length of a
 * text message and what a status means in words. No I/O, so the server and the UI share them.
 *
 * @module lib/leadMessages
 */

import type { LeadMessage } from '@/app/types/leadAutomationTypes';
import { formatRelativeDate } from './format-date';

/** What a template may refer to. */
export interface LeadTemplateData {
     /** {{imie}}: first name of the contact. */
     imie: string;
     /** {{firma}}: company name. */
     firma: string;
     /** {{#mail}}...{{/mail}}: kept when the e-mail reached the lead's mailbox provider. */
     mail: boolean;
     /** {{#nowy}}...{{/nowy}}: kept when nobody has contacted the lead yet. */
     nowy: boolean;
}

/** Sections and fields a template may use. */
const SECTIONS = ['mail', 'nowy'] as const;
const FIELDS = ['imie', 'firma'] as const;

/**
 * Fills a template. An unknown tag is left as it is; {@link templateProblem} reports it before saving.
 *
 * @param template - Text with {{fields}} and {{#sections}}.
 * @param data - Values.
 * @returns Final text.
 */
export function renderLeadTemplate(template: string, data: LeadTemplateData): string {
     let out = template;
     for (const name of SECTIONS) out = out.replace(new RegExp(`\\{\\{#${name}\\}\\}([\\s\\S]*?)\\{\\{/${name}\\}\\}`, 'g'), data[name] ? '$1' : '');
     // A replacer function, so "$&" typed in a form is not read as a pattern
     for (const name of FIELDS) out = out.replace(new RegExp(`\\{\\{${name}\\}\\}`, 'g'), () => data[name]);
     return out.replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * @param template - Text typed by the user.
 * @returns What is wrong with its tags, or null.
 */
export function templateProblem(template: string): string | null {
     const left = renderLeadTemplate(template, { imie: '', firma: '', mail: true, nowy: true }).match(/\{\{[^}]*\}\}?/);
     return left ? `Nieznany albo niedomknięty znacznik: ${left[0]}` : null;
}

/**
 * @param raw - Phone as typed or sent by a form.
 * @returns Number in E.164 (nine digits are Polish), or null when it is not a phone number.
 */
export function toE164(raw: string | null | undefined): string | null {
     if (!raw) return null;
     const compact = raw.replace(/[\s().-]/g, '').replace(/^00/, '+');
     if (/^\d{9}$/.test(compact)) return `+48${compact}`;
     if (/^48\d{9}$/.test(compact)) return `+${compact}`;
     return /^\+\d{10,15}$/.test(compact) ? compact : null;
}

/**
 * Polish letters and typographic marks written in plain ASCII. One such letter would turn the whole
 * message to Unicode, where a part holds 70 characters instead of 160 and costs more than twice as much.
 *
 * @param text - Any text.
 * @returns The same text without diacritics.
 */
export function toSmsText(text: string): string {
     return text
          .replace(/ł/g, 'l')
          .replace(/Ł/g, 'L')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[„”“]/g, '"')
          .replace(/[‚’‘]/g, "'")
          .replace(/[–—]/g, '-')
          .replace(/…/g, '...')
          .replace(/\u00a0/g, ' ');
}

/** GSM 03.38 characters that take two places in a message. */
const GSM_DOUBLE = /[\^{}\\[\]~|€]/g;

/**
 * @param text - Text after {@link toSmsText}.
 * @returns How many parts it is billed as.
 */
export function smsParts(text: string): number {
     const length = text.length + (text.match(GSM_DOUBLE)?.length ?? 0);
     return length <= 160 ? 1 : Math.ceil(length / 153);
}

/**
 * @param iso - Moment.
 * @param now - Current time.
 * @returns "dziś 14:05".
 */
export function momentLabel(iso: string, now = new Date()): string {
     const time = new Intl.DateTimeFormat('pl-PL', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
     return `${formatRelativeDate(iso, now)} ${time}`;
}

/** Status in words with the weight it should have on the card. */
export interface LeadMessageState {
     label: string;
     /** Second line: when, how often or why. */
     detail: string;
     tone: 'good' | 'neutral' | 'bad';
}

/**
 * @param message - Message.
 * @param now - Current time.
 * @returns What to show about it.
 */
export function leadMessageState(message: LeadMessage, now = new Date()): LeadMessageState {
     const at = (iso: string | null) => (iso ? momentLabel(iso, now) : '');
     switch (message.status) {
          case 'planned':
          case 'sending':
               return message.waiting ? { label: 'Czeka', detail: message.waiting, tone: 'bad' } : { label: 'Zaplanowany', detail: `Wyjdzie ${at(message.due_at)}`, tone: 'neutral' };
          case 'failed':
               return { label: message.sent_at ? 'Nie dotarł' : 'Nie wysłano', detail: message.reason ?? '', tone: 'bad' };
          case 'skipped':
               return { label: 'Pominięty', detail: message.reason ?? '', tone: 'neutral' };
          default:
               break;
     }
     if (message.opened_at) {
          const times = message.open_count > 1 ? `, razem ${message.open_count} razy` : '';
          return { label: 'Otwarty', detail: `Pierwszy raz ${at(message.opened_at)}${times}`, tone: 'good' };
     }
     if (message.status === 'delivered') return { label: message.channel === 'mail' ? 'Dostarczony, nieotwarty' : 'Dostarczony', detail: at(message.delivered_at ?? message.sent_at), tone: message.channel === 'mail' ? 'neutral' : 'good' };
     return { label: 'Wysłany', detail: `${at(message.sent_at)}, czekam na potwierdzenie`, tone: 'neutral' };
}
