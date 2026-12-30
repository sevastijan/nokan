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
import { getsNoMail } from './recipientState';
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
 * Forecast of a campaign's sending: its mailboxes, who still waits for a mail
 * and the day-by-day plan. Shared by the sending tab, the campaign list and
 * the results tab.
 *
 * @param db - Prisma client.
 * @param seq - Campaign.
 * @param now - Current time (tests pass a fixed one).
 * @returns Mailboxes of the pool, recipient counts, the zone and the plan.
 */
export async function sendForecast(db: Db, seq: ReadinessSequence, now: Date = new Date()) {
     const [pool, steps, enrollments] = await Promise.all([
          db.outreach_sequence_mailboxes.findMany({ where: { sequence_id: seq.id }, include: { outreach_mailboxes: true } }),
          db.outreach_steps.findMany({ where: { sequence_id: seq.id }, orderBy: { position: 'asc' }, select: { delay_days: true } }),
          db.outreach_enrollments.findMany({ where: { sequence_id: seq.id }, select: { status: true, next_step: true, next_send_at: true, crm_contacts: { select: { email: true, consent_status: true } } } }),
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

     const suppressed = await suppressedAmong(db, seq.workspace_id, enrollments.map((e) => e.crm_contacts.email).filter((e): e is string => !!e));
     /** @returns What the shared state rules need to know about the recipient. */
     const facts = (e: (typeof enrollments)[number]) => ({ status: e.status, email: e.crm_contacts.email, consent: e.crm_contacts.consent_status, suppressed: !!e.crm_contacts.email && suppressed.has(e.crm_contacts.email.trim().toLowerCase()) });
     const blocked = enrollments.filter((e) => getsNoMail(facts(e), seq.kind)).length;
     const queue = enrollments.filter((e) => e.status === 'active' && !getsNoMail(facts(e), seq.kind));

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
     return { mailboxes, active, sentToday, recipients: { total: enrollments.length, queued: queue.length, blocked }, timezone, plan };
}

/**
 * DKIM state of the sender domains of mailboxes.
 *
 * @param mailboxes - Mailboxes.
 * @param now - Current time.
 * @param resolve - DNS resolver (tests); the real one, with a short memory and a time limit, when left out.
 * @returns Each sender domain once, sorted, with whether it has a DKIM key.
 */
export async function senderDomains(mailboxes: Array<Parameters<typeof senderAddress>[0]>, now: Date = new Date(), resolve?: TxtResolver): Promise<Array<{ domain: string; dkim: boolean }>> {
     const names = [...new Set(mailboxes.map((m) => senderAddress(m).email.split('@')[1]?.toLowerCase()).filter((d): d is string => !!d))].sort();
     return Promise.all(names.map(async (domain) => ({ domain, dkim: await hasDkim(domain, resolve, now) })));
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
     const [workspace, forecast, test] = await Promise.all([
          db.outreach_workspaces.findUniqueOrThrow({ where: { id: seq.workspace_id }, select: { legal_footer: true, privacy_url: true } }),
          sendForecast(db, seq, now),
          db.outreach_audit_log.findFirst({ where: { workspace_id: seq.workspace_id, action: TEST_SENT_ACTION, details: { path: ['sequence_id'], equals: seq.id } }, orderBy: { created_at: 'desc' }, select: { created_at: true } }),
     ]);
     return {
          recipients: forecast.recipients,
          mailboxes: { pool: forecast.mailboxes.length, active: forecast.active.length },
          domains: await senderDomains(forecast.mailboxes, now, resolve),
          test_sent_at: test?.created_at.toISOString() ?? null,
          footer: { legal_footer: !!workspace.legal_footer?.trim(), privacy_url: !!workspace.privacy_url?.trim() },
          timezone: forecast.timezone,
          plan: forecast.plan,
     };
}
