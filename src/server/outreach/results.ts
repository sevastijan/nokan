/**
 * Results of campaigns: recipient states counted once for the campaign list
 * and the results tab, what happened to each recipient, the next mails and
 * the matters that wait for a person. Read-only.
 *
 * @module server/outreach/results
 */

import type { OutreachAttentionItem, OutreachCampaignResults, OutreachRecipientGroup, OutreachResultEvent, OutreachSequenceResults } from '@/app/types/outreachTypes';
import type { Db } from '@/server/db/client';
import type { TxtResolver } from './dns';
import { senderAddress } from './mailboxes';
import { sendForecast, senderDomains, type ReadinessSequence } from './readiness';
import { RECIPIENT_GROUPS, awaitsMail, recipientGroup } from './recipientState';
import { normaliseEmail, suppressedAmong } from './suppression';

/** Columns of a campaign the results need. */
export interface ResultsSequence extends ReadinessSequence {
     status: string;
}

/** Longest "Co się wydarzyło" list. */
const MAX_EVENTS = 50;
/** Rows of "Następne maile". */
const MAX_UPCOMING = 5;

/**
 * Loads the recipients of campaigns with everything their state depends on.
 *
 * @param db - Prisma client.
 * @param sequences - Campaigns (of one or more spaces).
 * @returns Recipients, each with its group.
 */
async function loadRecipients(db: Db, sequences: ResultsSequence[]) {
     if (sequences.length === 0) return [];
     const byId = new Map(sequences.map((s) => [s.id, s]));
     const rows = await db.outreach_enrollments.findMany({
          where: { sequence_id: { in: sequences.map((s) => s.id) } },
          orderBy: [{ next_send_at: { sort: 'asc', nulls: 'first' } }, { created_at: 'asc' }],
          select: {
               id: true,
               sequence_id: true,
               status: true,
               next_send_at: true,
               last_error: true,
               updated_at: true,
               crm_contacts: { select: { id: true, email: true, consent_status: true, consent_at: true, crm_companies: { select: { name: true } } } },
               _count: { select: { outreach_messages: { where: { direction: 'out' } } } },
               outreach_messages: { where: { direction: 'in', kind: 'reply' }, select: { id: true }, take: 1 },
          },
     });
     const suppressed = new Map<string, Set<string>>();
     for (const workspaceId of new Set(sequences.map((s) => s.workspace_id))) {
          const emails = rows.filter((r) => byId.get(r.sequence_id)?.workspace_id === workspaceId).map((r) => r.crm_contacts.email).filter((e): e is string => !!e);
          suppressed.set(workspaceId, await suppressedAmong(db, workspaceId, emails));
     }
     return rows.map((r) => {
          const seq = byId.get(r.sequence_id)!;
          const email = r.crm_contacts.email;
          const facts = { status: r.status, email, consent: r.crm_contacts.consent_status, suppressed: !!email && !!suppressed.get(seq.workspace_id)?.has(email.trim().toLowerCase()), sent: r._count.outreach_messages };
          return { ...r, facts, replied: r.outreach_messages.length > 0 || r.status === 'replied', group: recipientGroup(facts, seq.kind), waiting: awaitsMail(facts, seq.kind) };
     });
}

type Recipient = Awaited<ReturnType<typeof loadRecipients>>[number];

/**
 * Counts the recipients of one campaign.
 *
 * @param rows - Its recipients.
 * @returns Numbers without the forecast.
 */
function countRecipients(rows: Recipient[]): OutreachCampaignResults {
     const groups = Object.fromEntries(RECIPIENT_GROUPS.map((g) => [g, 0])) as Record<OutreachRecipientGroup, number>;
     for (const r of rows) groups[r.group] += 1;
     return { total: rows.length, sent: rows.filter((r) => r.facts.sent > 0).length, replies: rows.filter((r) => r.replied).length, waiting: rows.filter((r) => r.waiting).length, groups, next_send_at: null, last_date: null };
}

/**
 * Recipient states of campaigns, with the time of the next mail for those
 * that are sending. The campaign list and the results tab both use it.
 *
 * @param db - Prisma client.
 * @param sequences - Campaigns.
 * @param now - Current time (tests pass a fixed one).
 * @returns Numbers per campaign id, the recipients behind them and the forecast of sending campaigns.
 */
export async function campaignResults(db: Db, sequences: ResultsSequence[], now: Date = new Date()) {
     const recipients = await loadRecipients(db, sequences);
     const results = new Map<string, OutreachCampaignResults>();
     const forecasts = new Map<string, Awaited<ReturnType<typeof sendForecast>>>();
     for (const seq of sequences) {
          const entry = countRecipients(recipients.filter((r) => r.sequence_id === seq.id));
          if (seq.status === 'active' && entry.waiting > 0) {
               const forecast = await sendForecast(db, seq, now);
               forecasts.set(seq.id, forecast);
               entry.next_send_at = forecast.plan.firstSendAt;
               entry.last_date = forecast.plan.lastDate;
          }
          results.set(seq.id, entry);
     }
     return { results, recipients, forecasts };
}

/** Newest incoming messages of a recipient and the block-list entry of its address. */
interface EventSources {
     reply?: { snippet: string | null; created_at: Date };
     bounce?: { snippet: string | null; created_at: Date };
     suppression?: { reason: string; created_at: Date };
}

/**
 * @param r - Recipient.
 * @returns Whether "Co się wydarzyło" has a row for it: it answered, is blocked, or its sending failed.
 */
function hasEvent(r: Recipient): boolean {
     return r.group === 'consent' || r.group === 'reply' || r.group === 'blocked' || r.status === 'failed';
}

/**
 * What happened to a recipient, with the real reason: a failed sending shows
 * its error, an address on the block list shows why it is there, and a
 * recipient that was never mailed shows what is missing.
 *
 * @param r - Recipient for which {@link hasEvent} holds.
 * @param kind - Campaign kind.
 * @param src - Its newest incoming messages and block-list entry.
 * @returns The event.
 */
function toEvent(r: Recipient, kind: string, src: EventSources): OutreachResultEvent {
     const base = { enrollment_id: r.id, company: r.crm_contacts.crm_companies.name };
     const at = (date: Date | null | undefined) => (date ?? r.updated_at).toISOString();
     if (r.status === 'failed') return { ...base, kind: 'failed', snippet: r.last_error, at: at(null) };
     if (r.group === 'consent') return { ...base, kind: 'consent', snippet: src.reply?.snippet ?? null, at: at(r.crm_contacts.consent_at ?? src.reply?.created_at) };
     if (r.group === 'reply') return { ...base, kind: 'reply', snippet: src.reply?.snippet ?? null, at: at(src.reply?.created_at) };
     if (r.status === 'bounced') return { ...base, kind: 'bounced', snippet: src.bounce?.snippet || r.last_error, at: at(src.bounce?.created_at) };
     if (r.facts.consent === 'refused') return { ...base, kind: 'refused', snippet: src.reply?.snippet ?? null, at: at(r.crm_contacts.consent_at) };
     if (r.status === 'unsubscribed') return { ...base, kind: 'unsubscribed', snippet: null, at: at(src.suppression?.reason === 'unsubscribed' ? src.suppression.created_at : null) };
     if (r.facts.suppressed) {
          const reason = src.suppression?.reason;
          const known = reason === 'unsubscribed' || reason === 'bounced' || reason === 'refused' ? reason : 'blocked';
          return { ...base, kind: known, snippet: null, at: at(src.suppression?.created_at) };
     }
     if (!r.facts.email) return { ...base, kind: 'no_email', snippet: null, at: at(null) };
     if (kind === 'offer' && r.facts.consent !== 'granted') return { ...base, kind: 'no_consent', snippet: null, at: at(null) };
     return { ...base, kind: 'blocked', snippet: null, at: at(null) };
}

/**
 * Block-list entries of recipients' addresses (by address first, then by
 * domain; the space's own list and the global one).
 *
 * @param db - Prisma client.
 * @param workspaceId - Space.
 * @param recipients - Recipients whose address is on the list.
 * @returns Entry per enrollment id.
 */
async function suppressionsOf(db: Db, workspaceId: string, recipients: Recipient[]): Promise<Map<string, { reason: string; created_at: Date }>> {
     const addresses = recipients.map((r) => ({ id: r.id, ...normaliseEmail(r.facts.email ?? '') }));
     if (addresses.length === 0) return new Map();
     const rows = await db.outreach_suppressions.findMany({ where: { value: { in: [...new Set(addresses.flatMap((a) => [a.email, a.domain]).filter(Boolean))] }, OR: [{ workspace_id: workspaceId }, { workspace_id: null }] }, orderBy: { created_at: 'asc' }, select: { value: true, kind: true, reason: true, created_at: true } });
     const out = new Map<string, { reason: string; created_at: Date }>();
     for (const a of addresses) {
          const entry = rows.find((s) => s.kind === 'email' && s.value === a.email) ?? rows.find((s) => s.kind === 'domain' && s.value === a.domain);
          if (entry) out.set(a.id, entry);
     }
     return out;
}

/**
 * Everything the results tab shows for one campaign.
 *
 * @param db - Prisma client.
 * @param seq - Campaign.
 * @param now - Current time (tests pass a fixed one).
 * @returns Numbers, events, next mails and today's sending.
 */
export async function sequenceResults(db: Db, seq: ResultsSequence, now: Date = new Date()): Promise<OutreachSequenceResults> {
     const { results, recipients, forecasts } = await campaignResults(db, [seq], now);
     const happened = recipients.filter(hasEvent);
     const incoming = await db.outreach_messages.findMany({ where: { enrollment_id: { in: happened.map((r) => r.id) }, direction: 'in', kind: { in: ['reply', 'bounce'] } }, orderBy: { created_at: 'desc' }, select: { enrollment_id: true, kind: true, snippet: true, created_at: true } });
     const sources = new Map<string, EventSources>();
     for (const m of incoming) {
          const entry = sources.get(m.enrollment_id) ?? {};
          if (m.kind === 'reply') entry.reply ??= m;
          else entry.bounce ??= m;
          sources.set(m.enrollment_id, entry);
     }
     for (const [id, suppression] of await suppressionsOf(db, seq.workspace_id, happened.filter((r) => r.facts.suppressed))) sources.set(id, { ...sources.get(id), suppression });
     const events = happened.map((r) => toEvent(r, seq.kind, sources.get(r.id) ?? {})).sort((a, b) => b.at.localeCompare(a.at)).slice(0, MAX_EVENTS);

     const numbers = results.get(seq.id)!;
     const forecast = forecasts.get(seq.id);
     // Sending order of the scheduler: never mailed first, then by the planned time
     const queue = forecast ? recipients.filter((r) => r.waiting && r.status === 'active').slice(0, MAX_UPCOMING) : [];
     const upcoming = queue.map((r, i) => {
          const planned = r.next_send_at && r.next_send_at.getTime() > now.getTime() ? r.next_send_at.toISOString() : null;
          return { enrollment_id: r.id, company: r.crm_contacts.crm_companies.name, at: i === 0 ? numbers.next_send_at : planned };
     });
     const active = forecast?.active ?? [];
     return {
          results: numbers,
          events,
          upcoming,
          today: { sent: active.reduce((sum, m) => sum + (forecast?.sentToday.get(m.id) ?? 0), 0), limit: active.reduce((sum, m) => sum + m.daily_limit, 0) },
          senders: active.length ? { addresses: active.map((m) => senderAddress(m).email), start_hour: active[0].window_start_hour, end_hour: active[0].window_end_hour } : null,
     };
}

/**
 * Matters of a space that wait for a person: answers to handle, companies
 * that agreed and got no offer yet, and sender domains without a DKIM key.
 *
 * @param db - Prisma client.
 * @param workspaceId - Space.
 * @param now - Current time.
 * @param resolve - DNS resolver (tests); the real one when left out.
 * @returns The matters, most urgent first; empty when there is none.
 */
export async function workspaceAttention(db: Db, workspaceId: string, now: Date = new Date(), resolve?: TxtResolver): Promise<OutreachAttentionItem[]> {
     const sequences = await db.outreach_sequences.findMany({ where: { workspace_id: workspaceId, status: { not: 'archived' } }, orderBy: { created_at: 'desc' } });
     const recipients = await loadRecipients(db, sequences);
     const items: OutreachAttentionItem[] = [];

     const toHandle = new Map<string, number>();
     for (const r of recipients) if (r.group === 'reply') toHandle.set(r.sequence_id, (toHandle.get(r.sequence_id) ?? 0) + 1);
     const busiest = [...toHandle.entries()].sort((a, b) => b[1] - a[1])[0];
     if (busiest) items.push({ kind: 'replies', count: [...toHandle.values()].reduce((a, b) => a + b, 0), sequence_id: busiest[0] });

     // A company waits for the offer until an offer campaign that left the draft has it as a recipient
     const offers = sequences.filter((s) => s.kind === 'offer');
     const started = new Set(offers.filter((s) => s.status !== 'draft').map((s) => s.id));
     const offered = new Set(recipients.filter((r) => started.has(r.sequence_id)).map((r) => r.crm_contacts.id));
     const agreed = new Set(recipients.filter((r) => r.group === 'consent' && !offered.has(r.crm_contacts.id)).map((r) => r.crm_contacts.id));
     if (agreed.size > 0) items.push({ kind: 'offer', count: agreed.size, sequence_id: offers.find((s) => s.status === 'draft')?.id ?? null });

     const mailboxes = await db.outreach_mailboxes.findMany({ where: { workspace_id: workspaceId, status: 'active' } });
     for (const d of await senderDomains(mailboxes, now, resolve)) if (!d.dkim) items.push({ kind: 'dkim', domain: d.domain });
     return items;
}
