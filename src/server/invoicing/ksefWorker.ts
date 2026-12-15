/**
 * KSeF worker (NG-50, F3): sends issued invoices to KSeF and follows them to
 * a KSeF number and UPO.
 *
 * States of `invoices.ksef_status`:
 * - pending: issued, waiting to be sent (or to be retried after a failure),
 * - sent: in a KSeF session, waiting for the verdict,
 * - accepted: has a KSeF number and UPO,
 * - rejected: KSeF refused the invoice (e.g. semantic error, duplicate),
 * - error: could not be sent at all (bad data, retries exhausted).
 *
 * One tick: under a Postgres advisory lock, lease the due invoices (so a
 * second instance skips them), then per seller authenticate with the stored
 * KSeF token, check the sent ones, and send the pending ones in one online
 * session. Every step is logged in `ksef_events`; rejections and final errors
 * are announced on Slack.
 *
 * @module server/invoicing/ksefWorker
 */

import { createHash } from 'node:crypto';
import { buildFa3, KsefApiError, KsefClient, KsefStatusError, validateFa3, type KsefAuthTokens, type KsefEnvironment, type OnlineSession } from '@nokan/ksef';
import type { Prisma } from '@/generated/prisma/client';
import type { Db } from '@/server/db/client';
import { decryptKsefToken } from './crypto';
import { toFa3Invoice } from './fa3Mapping';

/** Advisory lock key of the worker ("ksef" in ASCII). */
const LOCK_KEY = 0x6b736566;
/** How long a leased invoice is left alone by other instances. */
const LEASE_MS = 5 * 60_000;
/** Invoices handled per tick. */
const BATCH = 20;
/** Failed tries before an invoice goes to "error". */
export const MAX_ATTEMPTS = 8;
/** Polling of a sent invoice: every 10 s, giving up after an hour. */
const STATUS_POLL_MS = 10_000;
const STATUS_GIVE_UP_MS = 60 * 60_000;
/** KSeF status codes that mean "still processing". */
const IN_PROGRESS = new Set([100, 150]);

/** What the worker needs from the outside, injectable for tests. */
export interface KsefWorkerDeps {
     /** Client for a seller's environment. */
     clientFor: (environment: KsefEnvironment) => KsefClient;
     /** Announces a problem that needs a person. */
     notify: (text: string) => Promise<void>;
     now?: () => Date;
}

/** What one tick did. */
export interface KsefTickResult {
     locked: boolean;
     sent: number;
     accepted: number;
     rejected: number;
     retried: number;
     failed: number;
}

/**
 * Retry delay after the n-th failed try: 30 s doubling, at most an hour.
 *
 * @param attempts - Failed tries so far (1 or more).
 * @returns Delay in milliseconds.
 */
export function backoffMs(attempts: number): number {
     return Math.min(30_000 * 2 ** Math.max(0, attempts - 1), 60 * 60_000);
}

/**
 * @param err - Thrown value.
 * @returns Whether trying again later may help (rate limit, server or network trouble).
 */
export function isRetryable(err: unknown): boolean {
     if (err instanceof KsefApiError) return err.retryable;
     if (err instanceof KsefStatusError) return false;
     // fetch failures (DNS, reset, timeout) surface as TypeError or AbortError
     return err instanceof TypeError || (err instanceof Error && err.name === 'AbortError');
}

/**
 * @param err - Thrown value.
 * @returns A short readable message, with KSeF details when there are any.
 */
export function describeError(err: unknown): string {
     if (err instanceof KsefStatusError) return `${err.code} ${err.description}${err.details.length ? `: ${err.details.join('; ')}` : ''}`;
     if (err instanceof KsefApiError) return `HTTP ${err.status}${err.details.length ? `: ${err.details.join('; ')}` : ''}`;
     return err instanceof Error ? err.message : String(err);
}

/**
 * Posts a plain message to the Slack incoming webhook in INVOICING_SLACK_WEBHOOK_URL,
 * or logs it when none is configured.
 *
 * @param text - Message.
 */
export async function notifySlack(text: string): Promise<void> {
     const url = process.env.INVOICING_SLACK_WEBHOOK_URL;
     if (!url) {
          console.warn('[ksef]', text);
          return;
     }
     try {
          const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
          if (!res.ok) console.error('[ksef] Slack webhook answered', res.status);
     } catch (err) {
          console.error('[ksef] Slack webhook failed', err);
     }
}

/** Relations the mapping and the worker read. */
const INVOICE_INCLUDE = {
     invoice_sellers: true,
     invoice_lines: true,
     corrects: { include: { invoice_lines: true } },
     advances_used: { include: { advance_invoice: { include: { invoice_lines: true } } } },
} satisfies Prisma.invoicesInclude;

/** Invoice as the worker loads it. */
type LoadedInvoice = Prisma.invoicesGetPayload<{ include: typeof INVOICE_INCLUDE }>;

/**
 * Takes the due invoices under the advisory lock and leases them.
 *
 * @param db - Prisma client.
 * @param now - Current time.
 * @returns Leased invoice ids, or null when another instance holds the lock.
 */
async function leaseDue(db: Db, now: Date): Promise<string[] | null> {
     return db.$transaction(async (tx) => {
          const [{ locked }] = await tx.$queryRaw<Array<{ locked: boolean }>>`SELECT pg_try_advisory_xact_lock(${LOCK_KEY}::bigint) AS locked`;
          if (!locked) return null;
          const due = await tx.invoices.findMany({
               where: { status: { in: ['issued', 'paid'] }, ksef_status: { in: ['pending', 'sent'] }, OR: [{ ksef_next_attempt_at: null }, { ksef_next_attempt_at: { lte: now } }] },
               orderBy: [{ issued_at: 'asc' }, { number: 'asc' }],
               take: BATCH,
               select: { id: true },
          });
          if (!due.length) return [];
          const ids = due.map((d) => d.id);
          await tx.invoices.updateMany({ where: { id: { in: ids } }, data: { ksef_next_attempt_at: new Date(now.getTime() + LEASE_MS) } });
          return ids;
     });
}

/**
 * Runs one tick of the worker. Never throws for a single invoice's trouble.
 *
 * @param db - Prisma client.
 * @param deps - KSeF client factory, notifier, clock.
 * @returns Counts of what happened.
 */
export async function runKsefTick(db: Db, deps: KsefWorkerDeps): Promise<KsefTickResult> {
     const now = deps.now ?? (() => new Date());
     const result: KsefTickResult = { locked: true, sent: 0, accepted: 0, rejected: 0, retried: 0, failed: 0 };
     const ids = await leaseDue(db, now());
     if (ids === null) return { ...result, locked: false };
     if (!ids.length) return result;

     const invoices = await db.invoices.findMany({ where: { id: { in: ids } }, include: INVOICE_INCLUDE, orderBy: [{ issued_at: 'asc' }, { number: 'asc' }] });
     const bySeller = new Map<string, LoadedInvoice[]>();
     for (const inv of invoices) bySeller.set(inv.seller_id, [...(bySeller.get(inv.seller_id) ?? []), inv]);

     for (const group of bySeller.values()) {
          await processSeller(db, deps, now, group, result);
     }
     return result;
}

/**
 * @param db - Prisma client.
 * @param invoiceId - Invoice, or null for a seller-level event.
 * @param operation - What was done.
 * @param fields - Reference, status code, message, payload.
 */
async function logEvent(db: Db, invoiceId: string | null, operation: string, fields: { reference?: string | null; statusCode?: number | null; message?: string | null; payload?: object } = {}): Promise<void> {
     await db.ksef_events.create({
          data: { invoice_id: invoiceId, operation, reference: fields.reference ?? null, status_code: fields.statusCode ?? null, message: fields.message?.slice(0, 2000) ?? null, payload: fields.payload ?? undefined },
     });
}

/**
 * Records a failed try: schedules a retry, or after {@link MAX_ATTEMPTS} (or
 * for an error that will not go away) marks the invoice as "error" and tells Slack.
 *
 * @param db - Prisma client.
 * @param deps - Notifier.
 * @param now - Clock.
 * @param inv - Invoice.
 * @param operation - Failed step.
 * @param err - What was thrown.
 * @param result - Counters to update.
 */
async function fail(db: Db, deps: KsefWorkerDeps, now: () => Date, inv: LoadedInvoice, operation: string, err: unknown, result: KsefTickResult): Promise<void> {
     const attempts = inv.ksef_attempts + 1;
     const message = describeError(err);
     const final = !isRetryable(err) || attempts >= MAX_ATTEMPTS;
     await logEvent(db, inv.id, operation, { statusCode: err instanceof KsefApiError ? err.status : err instanceof KsefStatusError ? err.code : null, message });
     if (final) {
          await db.invoices.update({ where: { id: inv.id }, data: { ksef_status: 'error', ksef_error: message, ksef_attempts: attempts, ksef_next_attempt_at: null } });
          result.failed += 1;
          await deps.notify(`KSeF: faktura ${inv.number} nie została wysłana (${operation}): ${message}`);
     } else {
          await db.invoices.update({ where: { id: inv.id }, data: { ksef_error: message, ksef_attempts: attempts, ksef_next_attempt_at: new Date(now().getTime() + backoffMs(attempts)) } });
          result.retried += 1;
     }
}

/**
 * A problem of the seller, not of the invoices (no token, token refused, KSeF
 * down at login): the invoices stay pending and are tried again with backoff,
 * without ever giving up, so they go out once the token is fixed. Slack hears
 * about it on the first failure of each invoice.
 *
 * @param db - Prisma client.
 * @param deps - Notifier.
 * @param now - Clock.
 * @param group - Invoices of the seller.
 * @param err - What went wrong.
 * @param result - Counters.
 */
async function waitForSeller(db: Db, deps: KsefWorkerDeps, now: () => Date, group: LoadedInvoice[], err: unknown, result: KsefTickResult): Promise<void> {
     const message = describeError(err);
     await logEvent(db, null, 'auth', { statusCode: err instanceof KsefApiError ? err.status : err instanceof KsefStatusError ? err.code : null, message, payload: { invoices: group.map((i) => i.id) } });
     let fresh = 0;
     for (const inv of group) {
          const attempts = inv.ksef_attempts + 1;
          if (attempts === 1) fresh += 1;
          await db.invoices.update({ where: { id: inv.id }, data: { ksef_error: message, ksef_attempts: attempts, ksef_next_attempt_at: new Date(now().getTime() + backoffMs(attempts)) } });
          result.retried += 1;
     }
     if (fresh) await deps.notify(`KSeF: nie mogę się zalogować, ${group.length} faktur czeka na wysyłkę: ${message}`);
}

/**
 * Handles the due invoices of one seller: authentication, verdicts of the
 * sent ones, then one session for the pending ones.
 *
 * @param db - Prisma client.
 * @param deps - Dependencies.
 * @param now - Clock.
 * @param group - Leased invoices of the seller.
 * @param result - Counters to update.
 */
async function processSeller(db: Db, deps: KsefWorkerDeps, now: () => Date, group: LoadedInvoice[], result: KsefTickResult): Promise<void> {
     const seller = group[0].invoice_sellers;
     if (!seller.ksef_token_enc) {
          await waitForSeller(db, deps, now, group, new Error('Brak tokena KSeF w ustawieniach faktur'), result);
          return;
     }
     const client = deps.clientFor(seller.ksef_env as KsefEnvironment);
     let auth: KsefAuthTokens;
     try {
          auth = await client.authenticateWithToken({ nip: seller.nip, token: decryptKsefToken(seller.ksef_token_enc) });
     } catch (err) {
          await waitForSeller(db, deps, now, group, err, result);
          return;
     }
     const access = auth.accessToken.token;

     for (const inv of group.filter((i) => i.ksef_status === 'sent')) {
          await checkSent(db, deps, now, client, access, inv, result);
     }

     const pending = group.filter((i) => i.ksef_status === 'pending');
     if (!pending.length) return;
     let session: OnlineSession;
     try {
          session = await client.openOnlineSession(access);
          await logEvent(db, null, 'session.open', { reference: session.referenceNumber });
     } catch (err) {
          for (const inv of pending) await fail(db, deps, now, inv, 'session.open', err, result);
          return;
     }
     try {
          for (const inv of pending) await sendOne(db, deps, now, client, access, session, inv, result);
     } finally {
          try {
               await client.closeOnlineSession(access, session.referenceNumber);
               await logEvent(db, null, 'session.close', { reference: session.referenceNumber });
          } catch (err) {
               await logEvent(db, null, 'session.close', { reference: session.referenceNumber, message: describeError(err) });
          }
     }
}

/**
 * Builds, validates and sends one invoice.
 *
 * @param db - Prisma client.
 * @param deps - Dependencies.
 * @param now - Clock.
 * @param client - KSeF client.
 * @param access - Access token.
 * @param session - Open session.
 * @param inv - Invoice.
 * @param result - Counters.
 */
async function sendOne(db: Db, deps: KsefWorkerDeps, now: () => Date, client: KsefClient, access: string, session: OnlineSession, inv: LoadedInvoice, result: KsefTickResult): Promise<void> {
     let xml: string;
     try {
          xml = buildFa3(toFa3Invoice(inv)).xml;
          const validation = await validateFa3(xml);
          if (!validation.valid) throw new Error(`FA(3) niezgodne ze schematem: ${validation.errors.slice(0, 3).join('; ')}`);
     } catch (err) {
          // bad data does not fix itself: a plain Error is not retryable
          await fail(db, deps, now, inv, 'build', err instanceof Error ? new Error(err.message) : err, result);
          return;
     }
     try {
          const sent = await client.sendInvoice(access, session, xml);
          await db.invoices.update({
               where: { id: inv.id },
               data: {
                    ksef_status: 'sent',
                    ksef_session_ref: session.referenceNumber,
                    ksef_ref: sent.referenceNumber,
                    ksef_xml: xml,
                    xml_sha256: createHash('sha256').update(xml).digest('hex'),
                    ksef_sent_at: now(),
                    ksef_error: null,
                    ksef_attempts: 0,
                    ksef_next_attempt_at: new Date(now().getTime() + STATUS_POLL_MS),
               },
          });
          await logEvent(db, inv.id, 'send', { reference: sent.referenceNumber, payload: { session: session.referenceNumber, size: sent.invoiceSize } });
          result.sent += 1;
     } catch (err) {
          await fail(db, deps, now, inv, 'send', err, result);
     }
}

/**
 * Reads the verdict of a sent invoice: KSeF number and UPO, a rejection, or
 * "still processing".
 *
 * @param db - Prisma client.
 * @param deps - Dependencies.
 * @param now - Clock.
 * @param client - KSeF client.
 * @param access - Access token.
 * @param inv - Invoice in state "sent".
 * @param result - Counters.
 */
async function checkSent(db: Db, deps: KsefWorkerDeps, now: () => Date, client: KsefClient, access: string, inv: LoadedInvoice, result: KsefTickResult): Promise<void> {
     if (!inv.ksef_session_ref || !inv.ksef_ref) {
          await db.invoices.update({ where: { id: inv.id }, data: { ksef_status: 'pending', ksef_next_attempt_at: null } });
          return;
     }
     try {
          const status = await client.getInvoiceStatus(access, inv.ksef_session_ref, inv.ksef_ref);
          if (IN_PROGRESS.has(status.status.code)) {
               const waited = now().getTime() - (inv.ksef_sent_at?.getTime() ?? now().getTime());
               if (waited > STATUS_GIVE_UP_MS) {
                    await fail(db, deps, now, inv, 'status', new Error(`KSeF nie przetworzył faktury przez ${Math.round(waited / 60_000)} min`), result);
               } else {
                    await db.invoices.update({ where: { id: inv.id }, data: { ksef_next_attempt_at: new Date(now().getTime() + STATUS_POLL_MS) } });
               }
               return;
          }
          if (status.status.code === 200 && status.ksefNumber) {
               const upo = await client.getInvoiceUpo(access, inv.ksef_session_ref, inv.ksef_ref);
               await db.invoices.update({
                    where: { id: inv.id },
                    data: { ksef_status: 'accepted', ksef_number: status.ksefNumber, ksef_upo: upo, ksef_accepted_at: now(), ksef_error: null, ksef_attempts: 0, ksef_next_attempt_at: null },
               });
               await logEvent(db, inv.id, 'accepted', { reference: status.ksefNumber, statusCode: 200 });
               result.accepted += 1;
               return;
          }
          const message = `${status.status.code} ${status.status.description}${status.status.details?.length ? `: ${status.status.details.join('; ')}` : ''}`;
          await db.invoices.update({ where: { id: inv.id }, data: { ksef_status: 'rejected', ksef_error: message, ksef_next_attempt_at: null } });
          await logEvent(db, inv.id, 'rejected', { reference: inv.ksef_ref, statusCode: status.status.code, message });
          result.rejected += 1;
          await deps.notify(`KSeF odrzucił fakturę ${inv.number}: ${message}`);
     } catch (err) {
          await fail(db, deps, now, inv, 'status', err, result);
     }
}
