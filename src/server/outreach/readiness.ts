/**
 * What the sending tab of a campaign shows before the start: who gets e-mails
 * and who is blocked, whether a mailbox can send, the DKIM key of the sender
 * domains, the test e-mail, the legal footer and the day-by-day forecast.
 * Read-only; nothing here starts or changes a campaign.
 *
 * @module server/outreach/readiness
 */

import { resolveTxt } from 'node:dns/promises';
import type { OutreachSendReadiness } from '@/app/types/outreachTypes';
import type { Db } from '@/server/db/client';
import { localDate, zonedInstant } from './calendar';
import { checkSenderDomain, type TxtResolver } from './dns';
import { senderAddress } from './mailboxes';
import { planSendDays } from './sendPlan';
import { suppressedAmong } from './suppression';

/** Audit action written when a mail of a campaign is sent to the caller as a test (`sendOutreachStepTest`). */
export const TEST_SENT_ACTION = 'sequence.test_sent';

/** Zone used when the campaign has no mailbox yet. */
const DEFAULT_TIMEZONE = 'Europe/Warsaw';

/** How long a domain's DKIM result is kept, so a page view does not repeat the DNS queries. */
const DKIM_CACHE_MS = 5 * 60 * 1000;
/** Longest wait for one DNS answer. */
const DNS_TIMEOUT_MS = 3000;

const dkimCache = new Map<string, { dkim: boolean; at: number }>();

/**
 * A resolver that gives up after {@link DNS_TIMEOUT_MS}.
 *
 * @param resolve - Resolver to wrap.
 * @returns Resolver that rejects when the answer takes too long.
 */
function withTimeout(resolve: TxtResolver): TxtResolver {
     return (name) =>
          new Promise((done, fail) => {
               const timer = setTimeout(() => fail(new Error('DNS timeout')), DNS_TIMEOUT_MS);
               resolve(name).then(done, fail).finally(() => clearTimeout(timer));
          });
}

/**
 * Whether a sender domain has a DKIM key. Results of the real resolver are
 * remembered for a few minutes; an injected resolver (tests) is always asked.
 *
 * @param domain - Sender domain.
 * @param resolve - Injected resolver, or undefined for the real one.
 * @param now - Current time.
 * @returns Whether a key was found.
 */
async function hasDkim(domain: string, resolve: TxtResolver | undefined, now: Date): Promise<boolean> {
     if (resolve) return (await checkSenderDomain(domain, ['google'], resolve)).dkim;
     const cached = dkimCache.get(domain);
     if (cached && now.getTime() - cached.at < DKIM_CACHE_MS && now.getTime() >= cached.at) return cached.dkim;
     const dkim = (await checkSenderDomain(domain, ['google'], withTimeout(resolveTxt))).dkim;
     dkimCache.set(domain, { dkim, at: now.getTime() });
     return dkim;
}

/** Columns of a sequence the readiness needs. */
export interface ReadinessSequence {
     id: string;
     workspace_id: string;
     kind: string;
     min_gap_seconds: number;
     max_gap_seconds: number;
     skip_holidays: boolean;
}

/**
 * Collects the state of a campaign before (or during) sending.
 *
 * @param db - Prisma client.
 * @param seq - Campaign.
 * @param now - Current time (tests pass a fixed one).
 * @param resolve - DNS resolver (tests); the real one, with a short memory and a time limit, when left out.
 * @returns Recipients, mailboxes, DKIM per domain, test, footer and the plan.
 */
export async function sendReadiness(db: Db, seq: ReadinessSequence, now: Date = new Date(), resolve?: TxtResolver): Promise<OutreachSendReadiness> {
     const [workspace, pool, steps, enrollments, test] = await Promise.all([
          db.outreach_workspaces.findUniqueOrThrow({ where: { id: seq.workspace_id }, select: { legal_footer: true, privacy_url: true } }),
          db.outreach_sequence_mailboxes.findMany({ where: { sequence_id: seq.id }, include: { outreach_mailboxes: true } }),
          db.outreach_steps.findMany({ where: { sequence_id: seq.id }, orderBy: { position: 'asc' }, select: { delay_days: true } }),
          db.outreach_enrollments.findMany({ where: { sequence_id: seq.id }, select: { status: true, next_step: true, next_send_at: true, crm_contacts: { select: { email: true, consent_status: true } } } }),
          db.outreach_audit_log.findFirst({ where: { workspace_id: seq.workspace_id, action: TEST_SENT_ACTION, details: { path: ['sequence_id'], equals: seq.id } }, orderBy: { created_at: 'desc' }, select: { created_at: true } }),
     ]);

     const mailboxes = pool.map((p) => p.outreach_mailboxes);
     const active = mailboxes.filter((m) => m.status === 'active');
     // The limit is a rolling 24 hours: an e-mail counts against today only if it is still inside the 24 hours when today's hours end
     const sentToday = new Map<string, number>();
     for (const m of active) {
          const closing = zonedInstant(localDate(now, m.timezone), m.window_end_hour, m.timezone);
          const since = new Date(closing.getTime() - 24 * 3600 * 1000);
          sentToday.set(m.id, await db.outreach_messages.count({ where: { direction: 'out', mailbox_id: m.id, created_at: { gt: since } } }));
     }

     const domainNames = [...new Set(mailboxes.map((m) => senderAddress(m).email.split('@')[1]?.toLowerCase()).filter((d): d is string => !!d))].sort();
     const domains = await Promise.all(domainNames.map(async (domain) => ({ domain, dkim: await hasDkim(domain, resolve, now) })));

     const suppressed = await suppressedAmong(db, seq.workspace_id, enrollments.map((e) => e.crm_contacts.email).filter((e): e is string => !!e));
     /** @returns Whether the recipient gets no e-mail from this campaign. */
     const isBlocked = (e: (typeof enrollments)[number]): boolean => {
          const contact = e.crm_contacts;
          if (e.status === 'unsubscribed' || e.status === 'bounced') return true;
          if (e.status !== 'active' && e.status !== 'paused') return false;
          if (!contact.email || contact.consent_status === 'refused' || suppressed.has(contact.email.trim().toLowerCase())) return true;
          return seq.kind === 'offer' && contact.consent_status !== 'granted';
     };
     const blocked = enrollments.filter(isBlocked).length;
     const queue = enrollments.filter((e) => e.status === 'active' && !isBlocked(e));

     const timezone = (active[0] ?? mailboxes[0])?.timezone ?? DEFAULT_TIMEZONE;
     const plan = planSendDays({
          now,
          timezone,
          mailboxes: active.map((m) => ({ daily_limit: m.daily_limit, window_start_hour: m.window_start_hour, window_end_hour: m.window_end_hour, sent_today: sentToday.get(m.id) ?? 0 })),
          minGapSeconds: seq.min_gap_seconds,
          maxGapSeconds: seq.max_gap_seconds,
          skipHolidays: seq.skip_holidays,
          stepDelays: steps.map((s) => s.delay_days),
          queue: queue.map((e) => ({ step: e.next_step, readyAt: e.next_send_at })),
     });

     return {
          recipients: { total: enrollments.length, queued: queue.length, blocked },
          mailboxes: { pool: mailboxes.length, active: active.length },
          domains,
          test_sent_at: test?.created_at.toISOString() ?? null,
          footer: { legal_footer: !!workspace.legal_footer?.trim(), privacy_url: !!workspace.privacy_url?.trim() },
          timezone,
          plan,
     };
}
