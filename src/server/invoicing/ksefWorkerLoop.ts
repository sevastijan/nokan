/**
 * Runs the KSeF worker every 30 seconds inside the Next.js server process.
 * Off unless KSEF_WORKER=on, so nothing reaches KSeF before the owner turns
 * it on. Buyer e-mails after acceptance also need INVOICING_MAIL=on. Several instances are safe: the tick takes an advisory lock and
 * leases what it handles.
 *
 * @module server/invoicing/ksefWorkerLoop
 */

import { KsefClient } from '@nokan/ksef';
import { getDb } from '@/server/db/client';
import { notifySlack, runKsefTick } from './ksefWorker';
import { mailAcceptedInvoices, resendInvoiceMailer } from './mail';

const INTERVAL_MS = 30_000;
let timer: NodeJS.Timeout | null = null;
let running = false;

/**
 * One guarded tick: skips when the previous one is still running and never throws.
 */
async function tick(): Promise<void> {
     if (running) return;
     running = true;
     try {
          const result = await runKsefTick(getDb(), { clientFor: (environment) => new KsefClient({ environment }), notify: notifySlack });
          if (result.sent || result.accepted || result.rejected || result.failed || result.retried) console.info('[ksef] tick', result);
          // Buyer e-mails only once KSeF gave the number, and only when INVOICING_MAIL=on
          if (result.locked && process.env.INVOICING_MAIL === 'on') {
               const mailed = await mailAcceptedInvoices(getDb(), resendInvoiceMailer);
               if (mailed) console.info('[ksef] mailed', mailed);
          }
     } catch (err) {
          console.error('[ksef] tick failed', err);
     } finally {
          running = false;
     }
}

/**
 * Starts the loop once per process, when KSEF_WORKER=on.
 */
export function startKsefWorker(): void {
     if (timer || process.env.KSEF_WORKER !== 'on') return;
     timer = setInterval(() => void tick(), INTERVAL_MS);
     timer.unref();
}
