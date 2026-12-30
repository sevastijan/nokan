/**
 * Pure helpers of the replies tab: its addresses, the two lists, what the
 * consent button will do, and folding the quoted original out of a reply.
 *
 * @module app/components/Outreach/repliesView
 */

import type { OutreachReplyItem, OutreachReplyOutcome, OutreachReplyThread } from '@/app/types/outreachTypes';
import { formatEndDay } from './resultsView';
import { plural } from './sendChecklist';

/** The two lists of the tab. */
export const REPLY_FILTERS = [
     { id: 'open', label: 'Do obsłużenia' },
     { id: 'all', label: 'Wszystkie' },
] as const;

/** Id of a list. */
export type ReplyFilter = (typeof REPLY_FILTERS)[number]['id'];

/** How a decision is named in the lists. */
export const OUTCOME_VIEW: Record<OutreachReplyOutcome, { label: string; tone: 'accent' | 'info' | 'neutral' }> = {
     consent: { label: 'zgoda', tone: 'accent' },
     question: { label: 'pytanie', tone: 'info' },
     refusal: { label: 'odmowa', tone: 'neutral' },
};

/** Name given to the offer draft created from the replies tab. */
export const OFFER_DRAFT_NAME = 'Oferta po zgodzie';

/**
 * @param raw - Raw `filter` parameter.
 * @returns The list to show; the waiting one for anything unknown.
 */
export function parseReplyFilter(raw: string | null | undefined): ReplyFilter {
     return raw === 'all' ? 'all' : 'open';
}

/**
 * @param workspaceId - Space.
 * @param opts - List (left out for the waiting one) and the open conversation.
 * @returns Address of the replies tab in that state.
 */
export function repliesHref(workspaceId: string, opts: { filter?: ReplyFilter; reply?: string | null } = {}): string {
     const params = new URLSearchParams({ tab: 'replies' });
     if (opts.filter === 'all') params.set('filter', 'all');
     if (opts.reply) params.set('reply', opts.reply);
     return `/outreach/${workspaceId}?${params}`;
}

/**
 * @param count - Conversations waiting.
 * @returns "3 nowe" for the tab, or undefined when nothing waits.
 */
export function newRepliesNote(count: number): string | undefined {
     return count > 0 ? `${count} ${plural(count, 'nowa', 'nowe', 'nowych')}` : undefined;
}

/**
 * The waiting conversation to open after the current one is handled: the next
 * one in the list, or the first when the current one was the last.
 *
 * @param items - Conversations of the open list.
 * @param currentId - Conversation just handled.
 * @returns Its id, or null when nothing else waits.
 */
export function nextWaiting(items: OutreachReplyItem[], currentId: string): string | null {
     const index = items.findIndex((i) => i.id === currentId);
     const rest = [...items.slice(index + 1), ...items.slice(0, Math.max(index, 0))].filter((i) => i.id !== currentId && !i.handled_at);
     return rest[0]?.id ?? null;
}

/** What a click on the consent button does. */
export type ConsentPlan = { kind: 'create' } | { kind: 'add'; offer: OutreachReplyThread['offers'][number]; confirm: boolean };

/**
 * Decides what the consent button does: without an offer campaign it proposes
 * creating a draft; otherwise it adds the company to the chosen campaign, and
 * asks first when that campaign is already sending.
 *
 * @param offers - Offer campaigns of the space.
 * @param chosenId - Campaign picked by the person; the first one when left out.
 * @returns The plan.
 */
export function consentPlan(offers: OutreachReplyThread['offers'], chosenId: string | null): ConsentPlan {
     const offer = offers.find((o) => o.id === chosenId) ?? offers[0];
     if (!offer) return { kind: 'create' };
     return { kind: 'add', offer, confirm: offer.status === 'active' };
}

/**
 * @param plan - What the consent button does.
 * @returns The sentence under the button.
 */
export function consentHint(plan: ConsentPlan): string {
     if (plan.kind === 'create') return 'Zapisze zgodę z datą. Nie ma jeszcze kampanii z ofertą, więc zaproponuje utworzenie jej szkicu.';
     const base = `Zapisze zgodę z datą i doda firmę do kampanii „${plan.offer.name}”.`;
     return plan.confirm ? `${base} Ta kampania już wysyła, więc przed dodaniem zapyta o potwierdzenie.` : base;
}

/** Lines that open the quoted original in common mail programs. */
const QUOTE_HEADER = /^(W dniu .+ (napisał|napisała|napisał\(a\)|pisze):?|On .+ wrote:|Dnia .+ napisał\(a\):|-{2,} ?(Original Message|Wiadomość oryginalna|Forwarded message) ?-{2,}|_{10,}|Od: .+|From: .+)$/i;

/**
 * Splits a reply into what the person wrote and the quoted original under it.
 * The whole text is kept: the quote is only folded away on the screen.
 *
 * @param text - Whole text of the reply.
 * @returns The reply and the quote (null when there is none, or when nothing would be left of the reply).
 */
export function splitQuoted(text: string): { reply: string; quoted: string | null } {
     const lines = text.split('\n');
     let start = lines.findIndex((line) => QUOTE_HEADER.test(line.trim()));
     if (start === -1) {
          // A trailing block of ">" lines without a header
          let i = lines.length;
          while (i > 0 && (lines[i - 1].trim().startsWith('>') || lines[i - 1].trim() === '')) i -= 1;
          if (i < lines.length && lines.slice(i).some((l) => l.trim().startsWith('>'))) start = i;
     }
     if (start <= 0) return { reply: text, quoted: null };
     const reply = lines.slice(0, start).join('\n').trim();
     const quoted = lines.slice(start).join('\n').trim();
     return reply && quoted ? { reply, quoted } : { reply: text, quoted: null };
}

/**
 * @param iso - When a campaign mail went out.
 * @param timeZone - IANA zone; the browser's when left out.
 * @returns "w środę 30 grudnia o 8:14".
 */
export function formatSentAt(iso: string, timeZone?: string): string {
     const date = new Date(iso);
     return `${formatEndDay(date.toLocaleDateString('sv-SE', { timeZone }))} o ${date.toLocaleTimeString('pl-PL', { hour: 'numeric', minute: '2-digit', timeZone })}`;
}

/**
 * Only an address of Gmail itself is offered as a link.
 *
 * @param url - Address from the server.
 * @returns The address, or null.
 */
export function gmailLink(url: string | null): string | null {
     return url && url.startsWith('https://mail.google.com/') ? url : null;
}
